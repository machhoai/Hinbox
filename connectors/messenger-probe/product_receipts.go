package main

import (
	"context"
	"encoding/json"
	"fmt"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	waTypes "go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"strconv"
	"time"
)

type productReceipt struct {
	Thread   string `json:"threadId"`
	Kind     string `json:"kind"`
	Source   string `json:"sourceId"`
	Through  int64  `json:"throughTime"`
	ReadAt   int64  `json:"readAt,omitempty"`
	Actor    string `json:"actorId"`
	State    string `json:"state"`
	SelfRead bool   `json:"selfRead"`
}

func (h *productHost) openReceipts(data *table.LSTable) {
	receipts := []productReceipt{}
	scope := func(id, actor int64) (string, string) {
		h.catalog.mutex.Lock()
		t, ok := h.catalog.threads[id]
		h.catalog.mutex.Unlock()
		kind, thread := "group", fmt.Sprint(id)
		if t.Type.IsOneToOne() || (!ok && actor == id) {
			kind = "user"
		}
		if t.Type.IsWhatsApp() && t.JID > 0 {
			server := waTypes.GroupServer
			if kind == "user" {
				server = waTypes.MessengerServer
			}
			thread = waTypes.NewJID(fmt.Sprint(t.JID), server).String()
		}
		return thread, kind
	}
	appendRead := func(threadID, actor, watermark, readAt int64) {
		if threadID <= 0 || actor <= 0 || watermark <= 0 {
			return
		}
		thread, kind := scope(threadID, actor)
		receipts = append(receipts, productReceipt{Thread: thread, Kind: kind, Through: watermark, ReadAt: max(0, readAt), Actor: fmt.Sprint(actor), State: "read", SelfRead: actor == h.catalog.selfID})
	}
	appendDelivery := func(threadID, actor, watermark int64) {
		if threadID <= 0 || actor <= 0 || watermark <= 0 || actor == h.catalog.selfID {
			return
		}
		thread, kind := scope(threadID, actor)
		receipts = append(receipts, productReceipt{Thread: thread, Kind: kind, Through: watermark, Actor: fmt.Sprint(actor), State: "delivered"})
	}
	for _, r := range data.LSUpdateReadReceipt {
		appendRead(r.ThreadKey, r.ContactId, r.ReadWatermarkTimestampMs, r.ReadActionTimestampMs)
	}
	for _, r := range data.LSUpdateDeliveryReceipt {
		appendDelivery(r.ThreadKey, r.ContactId, r.DeliveredWatermarkTimestampMs)
	}
	for _, r := range data.LSAddParticipantIdToGroupThread {
		appendRead(r.ThreadKey, r.ContactId, r.ReadWatermarkTimestampMs, r.ReadActionTimestampMs)
		appendDelivery(r.ThreadKey, r.ContactId, r.DeliveredWatermarkTimestampMs)
	}
	// A thread snapshot also carries this account's read watermark. This
	// reconciles reads performed while the desktop listener was offline.
	appendThreadRead := func(thread table.ThreadInfo) {
		rawID, kind := thread.GetThreadKey(), thread.GetThreadType()
		stamp := thread.GetLastReadWatermarkTimestampMs()
		if rawID <= 0 || stamp <= 0 || kind.IsWhatsApp() || kind == table.UNKNOWN_THREAD_TYPE {
			return
		}
		h.catalog.mutex.Lock()
		current := h.catalog.threads[rawID]
		h.catalog.mutex.Unlock()
		if current.Type.IsWhatsApp() {
			return
		}
		threadKind := "group"
		if kind.IsOneToOne() {
			threadKind = "user"
		}
		receipts = append(receipts, productReceipt{Thread: fmt.Sprint(rawID), Kind: threadKind, Through: stamp, State: "read", SelfRead: true})
	}
	for _, thread := range data.LSDeleteThenInsertThread {
		appendThreadRead(thread)
	}
	for _, thread := range data.LSUpdateOrInsertThread {
		appendThreadRead(thread)
	}
	for _, r := range data.LSMarkThreadRead {
		if r.LastReadWatermarkTimestampMs > 0 {
			thread, kind := scope(r.ThreadKey, 0)
			receipts = append(receipts, productReceipt{Thread: thread, Kind: kind, Through: r.LastReadWatermarkTimestampMs, State: "read", SelfRead: true})
		}
	}
	for _, r := range data.LSMarkThreadReadV2 {
		if r.LastReadWatermarkTimestampMs > 0 {
			thread, kind := scope(r.ThreadKey, 0)
			receipts = append(receipts, productReceipt{Thread: thread, Kind: kind, Through: r.LastReadWatermarkTimestampMs, State: "read", SelfRead: true})
		}
	}
	for i := 0; i < len(receipts); i += 100 {
		end := i + 100
		if end > len(receipts) {
			end = len(receipts)
		}
		h.commit("receipts", map[string]any{"receipts": receipts[i:end]})
	}
}
func (h *productHost) encryptedReceipt(evt *events.Receipt) {
	self := evt.Type == waTypes.ReceiptTypeReadSelf || evt.IsFromMe ||
		(h.catalog.selfID > 0 && evt.Sender.User == strconv.FormatInt(h.catalog.selfID, 10))
	state := ""
	switch evt.Type {
	case waTypes.ReceiptTypeRead, waTypes.ReceiptTypeReadSelf:
		state = "read"
	case waTypes.ReceiptTypeDelivered:
		if self {
			return
		}
		state = "delivered"
	default:
		return
	}
	chat := evt.Chat.ToNonAD()
	if chat.IsEmpty() || (!self && evt.Sender.IsEmpty()) {
		return
	}
	rows := []productReceipt{}
	var readAt int64
	if state == "read" {
		readAt = max(0, evt.Timestamp.UnixMilli())
	}
	for _, id := range evt.MessageIDs {
		if id != "" {
			rows = append(rows, productReceipt{Thread: chat.String(), Kind: targetKind(chat), Source: string(id), ReadAt: readAt, Actor: evt.Sender.ToNonAD().String(), State: state, SelfRead: self})
		}
	}
	for i := 0; i < len(rows); i += 100 {
		end := i + 100
		if end > len(rows) {
			end = len(rows)
		}
		h.commit("receipts", map[string]any{"receipts": rows[i:end]})
	}
}

type productRead struct {
	Source  string          `json:"sourceId"`
	Sender  string          `json:"sender"`
	Context json.RawMessage `json:"context"`
}

func (h *productHost) markRead(ctx context.Context, client *messagix.Client, p *encryptedProbe, cmd productCommand) bool {
	if id, e := strconv.ParseInt(cmd.Thread, 10, 64); e == nil {
		if cmd.ThroughTime <= 0 {
			return false
		}
		response, e := client.ExecuteTasks(ctx, &socket.ThreadMarkReadTask{ThreadId: id, LastReadWatermarkTs: cmd.ThroughTime, SyncGroup: 1})
		if e == nil && response != nil {
			h.openReceipts(response)
			return true
		}
		return false
	}
	target, e := waTypes.ParseJID(cmd.Thread)
	if p == nil || e != nil || (target.Server != waTypes.MessengerServer && target.Server != waTypes.GroupServer) {
		return false
	}
	grouped := map[waTypes.JID][]waTypes.MessageID{}
	for _, r := range cmd.ReadMessages {
		sender := r.Sender
		if sender == "" {
			var c struct {
				Sender string `json:"sender"`
			}
			_ = json.Unmarshal(r.Context, &c)
			sender = c.Sender
		}
		jid, e := waTypes.ParseJID(sender)
		if e != nil || jid.IsEmpty() || r.Source == "" {
			continue
		}
		grouped[jid] = append(grouped[jid], waTypes.MessageID(r.Source))
	}
	if len(grouped) == 0 {
		return false
	}
	for sender, ids := range grouped {
		if p.client.MarkRead(ctx, ids, time.Now(), target, sender) != nil {
			return false
		}
	}
	return true
}
