package main

// G2 uses the pinned protocol implementation with its own private transport.
// G0 evidence and sessions are never imported into this mode.
import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"github.com/rs/zerolog"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/cookies"
	"go.mau.fi/mautrix-meta/pkg/messagix/methods"
	"go.mau.fi/mautrix-meta/pkg/messagix/securehistory"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/mautrix-meta/pkg/messagix/types"
	"go.mau.fi/util/exhttp"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waConsumerApplication"
	"go.mau.fi/whatsmeow/proto/waMsgApplication"
	waTypes "go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
	"os"
	"strconv"
	"sync"
	"sync/atomic"
	"time"
)

func productID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		os.Exit(1)
	}
	b[6] = (b[6] & 15) | 64
	b[8] = (b[8] & 63) | 128
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
}

type productHost struct {
	writer     func(map[string]any)
	events     atomic.Uint64
	decrypted  atomic.Uint64
	failures   atomic.Uint64
	backfill   sync.Map
	output     sync.Mutex
	checkpoint sync.Mutex
	revision   uint64
	acks       sync.Map
	ctx        context.Context
	catalog    *threadCatalog
}

func (h *productHost) write(v map[string]any) {
	h.output.Lock()
	defer h.output.Unlock()
	v["version"] = 2
	if h.writer != nil {
		h.writer(v)
		return
	}
	_ = json.NewEncoder(os.Stdout).Encode(v)
}
func (h *productHost) commit(kind string, v map[string]any) {
	id := productID()
	ack := make(chan struct{})
	h.acks.Store(id, ack)
	defer h.acks.Delete(id)
	v["kind"] = kind
	v["id"] = id
	h.write(v)
	select {
	case <-ack:
	case <-h.ctx.Done():
		os.Exit(1)
	case <-time.After(20 * time.Second):
		os.Exit(1)
	}
}
func (h *productHost) event(value any) {
	v, ok := value.(map[string]any)
	if !ok {
		if strings, ok := value.(map[string]string); ok {
			v = map[string]any{}
			for k, x := range strings {
				v[k] = x
			}
		} else {
			return
		}
	}
	if v["event"] == "error" {
		if v["code"] == "checkpoint_failed" {
			os.Exit(1)
		}
		h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_partial"})
	}
	if v["event"] == "e2ee_disconnected" {
		h.write(map[string]any{"kind": "status", "phase": "connecting"})
	}
	if v["event"] == "e2ee_connected" {
		h.write(map[string]any{"kind": "status", "phase": "connected"})
	}
	if v["event"] == "history_restored" {
		state := "partial"
		if v["status"] == "passed" || v["status"] == "already_restored" {
			state = "ready"
		}
		h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_" + state})
	}
	if v["event"] == "encrypted_message" {
		h.decrypted.Add(1)
	}
	if v["event"] == "e2ee_event" {
		h.events.Add(1)
		if v["kind"] == "*events.UndecryptableMessage" {
			h.failures.Add(1)
		}
	}
	if v["event"] == "private_checkpoint" {
		h.checkpoint.Lock()
		defer h.checkpoint.Unlock()
		h.revision++
		h.commit("checkpoint", map[string]any{"revision": h.revision, "payload": map[string]any{"cookies": v["cookies"], "deviceStore": v["deviceStore"], "historyDevice": v["historyDevice"]}})
	}
}
func (h *productHost) title(thread conversation) string {
	name := thread.Name
	if name == "" {
		name = h.catalog.contacts[thread.ID]
	}
	if name == "" {
		name = h.catalog.contacts[thread.JID]
	}
	if name == "" {
		for member := range h.catalog.participants[thread.ID] {
			if member != h.catalog.selfID {
				name = h.catalog.contacts[member]
				if name != "" {
					break
				}
			}
		}
	}
	if name == "" {
		name = "Hội thoại Messenger"
	}
	return name
}
func (h *productHost) open(data *table.LSTable, historical bool) {
	if data == nil {
		return
	}
	h.catalog.observe(data)
	if len(data.LSDeleteThenInsertThread)+len(data.LSUpdateOrInsertThread)+len(data.LSVerifyHybridThreadExists)+len(data.LSUpdateThreadAuthorityAndMappingWithOTIDFromJID)+len(data.LSDeleteThenInsertContact) > 0 {
		h.inventory()
	}
	rows := append([]*table.LSInsertMessage{}, data.LSInsertMessage...)
	for _, r := range data.LSUpsertMessage {
		rows = append(rows, r.ToInsert())
	}
	for _, m := range rows {
		h.catalog.mutex.Lock()
		thread, ok := h.catalog.threads[m.ThreadKey]
		name := h.title(thread)
		h.catalog.mutex.Unlock()
		if !ok || thread.Type.IsWhatsApp() {
			continue
		}
		kind := "group"
		if thread.Type.IsOneToOne() {
			kind = "user"
		}
		content := "text"
		body := m.Text
		if body == "" {
			content = "unsupported"
			body = "[Nội dung chưa hỗ trợ]"
		}
		_, backfilling := h.backfill.Load(m.ThreadKey)
		h.message(fmt.Sprint(m.ThreadKey), m.MessageId, kind, name, body, content, m.TimestampMs, m.SenderId == h.catalog.selfID, historical || backfilling)
	}
}
func (h *productHost) inventory() {
	h.catalog.mutex.Lock()
	rows := []map[string]any{}
	for _, thread := range h.catalog.threads {
		kind := "group"
		if thread.Type.IsOneToOne() {
			kind = "user"
		}
		id := fmt.Sprint(thread.ID)
		if thread.Type.IsWhatsApp() {
			if thread.JID == 0 {
				continue
			}
			server := waTypes.MessengerServer
			if kind == "group" {
				server = waTypes.GroupServer
			}
			id = waTypes.NewJID(fmt.Sprint(thread.JID), server).String()
		}
		if thread.Type != table.ONE_TO_ONE && thread.Type != table.GROUP_THREAD && !thread.Type.IsWhatsApp() {
			continue
		}
		rows = append(rows, map[string]any{"threadId": id, "kind": kind, "title": h.title(thread), "sourceTime": thread.Activity, "preview": thread.Snippet})
	}
	h.catalog.mutex.Unlock()
	for i := 0; i < len(rows); i += 100 {
		end := i + 100
		if end > len(rows) {
			end = len(rows)
		}
		h.commit("conversations", map[string]any{"conversations": rows[i:end]})
	}
}
func (h *productHost) message(thread, id, kind, title, body, content string, ts int64, self, historical bool) {
	if id == "" || ts <= 0 || len(body) > 32000 {
		return
	}
	h.commit("messages", map[string]any{"messages": []map[string]any{{"threadId": thread, "sourceId": id, "kind": kind, "title": title, "body": body, "contentType": content, "sourceTime": ts, "selfSent": self, "historical": historical}}})
}
func (h *productHost) encrypted(evt *events.FBMessage) {
	target := evt.Info.Chat
	name := "Hội thoại Messenger"
	h.catalog.mutex.Lock()
	for _, thread := range h.catalog.threads {
		if fmt.Sprint(thread.JID) == target.User {
			name = h.title(thread)
			break
		}
	}
	h.catalog.mutex.Unlock()
	content := evt.GetConsumerApplication().GetPayload().GetContent()
	body := "[Nội dung chưa hỗ trợ]"
	kind := "unsupported"
	if content.GetMessageText() != nil {
		body = content.GetMessageText().GetText()
		kind = "text"
	}
	h.message(target.String(), string(evt.Info.ID), targetKind(target), name, body, kind, evt.Info.Timestamp.UnixMilli(), evt.Info.IsFromMe, false)
}

type productCommand struct {
	Version    int    `json:"version"`
	Kind       string `json:"kind"`
	ID         string `json:"id"`
	Thread     string `json:"threadId"`
	ThreadKind string `json:"threadKind"`
	Body       string `json:"body"`
	PIN        string `json:"pin"`
	Before     int64  `json:"before"`
	BeforeID   string `json:"beforeId"`
}

func runProduct() {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 4096), 8*1024*1024)
	if !scanner.Scan() {
		return
	}
	var start struct {
		Version  int    `json:"version"`
		Kind     string `json:"kind"`
		Revision uint64 `json:"revision"`
		Session  struct {
			Cookies     map[cookies.MetaCookieName]string `json:"cookies"`
			DeviceStore []byte                            `json:"deviceStore"`
			History     *securehistory.Device             `json:"historyDevice"`
		} `json:"session"`
	}
	if json.Unmarshal(scanner.Bytes(), &start) != nil || start.Version != 2 || start.Kind != "start" {
		return
	}
	h := &productHost{ctx: ctx, revision: start.Revision, catalog: newCatalog()}
	productOutput = h.event
	commands := make(chan productCommand, 8)
	go func() {
		defer cancel()
		for scanner.Scan() {
			var cmd productCommand
			if json.Unmarshal(scanner.Bytes(), &cmd) != nil || cmd.Version != 2 {
				return
			}
			if cmd.Kind == "ack" {
				if ack, ok := h.acks.LoadAndDelete(cmd.ID); ok {
					close(ack.(chan struct{}))
				}
			} else if cmd.Kind == "stop" {
				return
			} else {
				select {
				case commands <- cmd:
				case <-ctx.Done():
					return
				}
			}
		}
	}()
	go func() {
		ticker := time.NewTicker(10 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				h.write(map[string]any{"kind": "heartbeat"})
				h.write(map[string]any{"kind": "metrics", "decrypted": h.decrypted.Load(), "failures": h.failures.Load(), "events": h.events.Load()})
			case <-ctx.Done():
				return
			}
		}
	}()
	jar := &cookies.Cookies{Platform: types.Facebook}
	jar.UpdateValues(start.Session.Cookies)
	if len(jar.GetMissingCookieNames()) > 0 {
		return
	}
	gate := newFaultDialer()
	client := messagix.NewClient(jar, zerolog.Nop(), &messagix.Config{ClientSettings: exhttp.SensibleClientSettings.WithDial(gate.DialContext)})
	defer client.Disconnect()
	authCtx, authCancel := context.WithTimeout(ctx, 60*time.Second)
	account, data, err := client.LoadMessagesPage(authCtx)
	authCancel()
	if err != nil {
		return
	}
	name := "Messenger"
	if account != nil {
		name = account.GetName()
	}
	h.catalog.selfID = jar.GetUserID()
	h.checkpoint.Lock()
	h.revision++
	h.commit("checkpoint", map[string]any{"revision": h.revision, "payload": map[string]any{"cookies": jar.GetAll(), "deviceStore": start.Session.DeviceStore, "historyDevice": start.Session.History}})
	h.checkpoint.Unlock()
	h.commit("account", map[string]any{"sourceId": fmt.Sprint(jar.GetUserID()), "displayName": name})
	h.open(data, true)
	client.SetEventHandler(func(_ context.Context, evt any) {
		if rows, ok := evt.(*table.LSTable); ok {
			h.open(rows, false)
		}
	})
	go func() {
		if client.Connect(ctx) != nil {
			cancel()
		}
	}()
	encrypted, err := startEncrypted(ctx, client, jar.GetUserID(), start.Session.DeviceStore, start.Session.History, gate)
	if err != nil {
		return
	}
	defer encrypted.close()
	encrypted.client.AddEventHandler(func(value any) {
		if evt, ok := value.(*events.FBMessage); ok {
			encrypted.checkpoint()
			h.encrypted(evt)
		}
	})
	history := "partial"
	if start.Session.History != nil && start.Session.History.ID != "" {
		history = "ready"
	}
	h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_" + history})
	for {
		select {
		case <-ctx.Done():
			return
		case cmd := <-commands:
			if cmd.Kind == "network_test" {
				gate.setOffline(true)
				h.write(map[string]any{"kind": "status", "phase": "connecting"})
				time.AfterFunc(45*time.Second, func() {
					gate.setOffline(false)
					client.ForceReconnect()
					if !encrypted.client.IsConnected() {
						_ = encrypted.client.Connect()
					}
				})
				continue
			}
			if cmd.Kind == "send_text" {
				h.send(ctx, client, encrypted, cmd)
			} else if cmd.Kind == "restore_history" {
				encrypted.restoreHistory(cmd.PIN)
				cmd.PIN = ""
			} else if cmd.Kind == "history" {
				h.archive(encrypted, cmd)
			} else {
				return
			}
		}
	}
}
func (h *productHost) archive(p *encryptedProbe, cmd productCommand) {
	if id, err := strconv.ParseInt(cmd.Thread, 10, 64); err == nil {
		ctx, cancel := context.WithTimeout(p.ctx, 30*time.Second)
		defer cancel()
		h.backfill.Store(id, true)
		defer h.backfill.Delete(id)
		var task socket.Task = &socket.FetchMessagesTask{ThreadKey: id, Direction: 0, ReferenceTimestampMs: cmd.Before, ReferenceMessageId: cmd.BeforeID, SyncGroup: 1, Cursor: p.meta.GetCursor(1)}
		if cmd.BeforeID == "" {
			task = &socket.CreateThreadTask{ThreadFBID: id, SyncGroup: 1}
		}
		rows, err := p.meta.ExecuteTasks(ctx, task)
		if err == nil {
			h.open(rows, true)
		}
		h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_ready"})
		return
	}
	target, err := waTypes.ParseJID(cmd.Thread)
	if err != nil || (target.Server != waTypes.MessengerServer && target.Server != waTypes.GroupServer) {
		return
	}
	p.historyMutex.Lock()
	device := p.history
	p.historyMutex.Unlock()
	if device == nil || device.ID == "" {
		h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_partial"})
		return
	}
	ctx, cancel := context.WithTimeout(p.ctx, 45*time.Second)
	defer cancel()
	before := cmd.Before
	if before <= 0 {
		before = time.Now().Add(time.Minute).UnixMilli()
	}
	page, err := p.meta.GetSecureHistoryClient().FetchMessages(ctx, device, target.User, true, before, 20)
	if err != nil {
		return
	}
	updated, err := device.WithEpochs(page.Epochs)
	if err != nil {
		return
	}
	p.historyMutex.Lock()
	p.history = updated
	p.historyMutex.Unlock()
	p.checkpoint()
	rows := page.Decrypt(ctx, updated, target.User, p.meta.GetCookies().GetUserID(), target.Server == waTypes.GroupServer)
	name := "Hội thoại Messenger"
	h.catalog.mutex.Lock()
	for _, thread := range h.catalog.threads {
		if fmt.Sprint(thread.JID) == target.User {
			name = h.title(thread)
			break
		}
	}
	h.catalog.mutex.Unlock()
	for _, r := range rows {
		if r.Message == nil || r.Message.Message == nil {
			continue
		}
		var app waMsgApplication.MessageApplication
		if proto.Unmarshal(r.Message.Message.GetEncryptedTransportMessage(), &app) != nil {
			continue
		}
		decoded, err := whatsmeow.DecodeFBApplication(&app)
		if err != nil {
			continue
		}
		content := decoded.GetConsumerApplication().GetPayload().GetContent()
		body := "[Nội dung chưa hỗ trợ]"
		kind := "unsupported"
		if content.GetMessageText() != nil {
			body = content.GetMessageText().GetText()
			kind = "text"
		}
		meta := r.Message.Message.GetMetadata()
		h.message(target.String(), meta.GetMessageID(), targetKind(target), name, body, kind, r.Message.TimestampMS, meta.GetSenderID() == fmt.Sprint(h.catalog.selfID), true)
	}
	h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_ready"})
}
func (h *productHost) send(ctx context.Context, client *messagix.Client, p *encryptedProbe, cmd productCommand) {
	state := "failed"
	var provider any
	defer func() {
		h.write(map[string]any{"kind": "send_result", "id": cmd.ID, "state": state, "providerId": provider})
	}()
	if cmd.Body == "" || len(cmd.Body) > 32000 || (cmd.ThreadKind != "user" && cmd.ThreadKind != "group") {
		return
	}
	sendCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	if id, err := strconv.ParseInt(cmd.Thread, 10, 64); err == nil {
		h.catalog.mutex.Lock()
		thread, ok := h.catalog.threads[id]
		h.catalog.mutex.Unlock()
		if !ok || thread.Type.IsWhatsApp() {
			return
		}
		if (cmd.ThreadKind == "user") != thread.Type.IsOneToOne() {
			return
		}
		if client.WaitUntilCanSendMessages(sendCtx, 10*time.Second) != nil {
			return
		}
		otid := methods.GenerateEpochID()
		state = "unknown"
		response, err := client.ExecuteTasks(sendCtx, &socket.SendMessageTask{ThreadId: id, Otid: otid, Text: cmd.Body, Source: table.MESSENGER_INBOX_IN_THREAD, InitiatingSource: table.FACEBOOK_INBOX, SendType: table.TEXT, SyncGroup: 1})
		if err == nil && response != nil {
			for _, r := range response.LSReplaceOptimsiticMessage {
				if r.OfflineThreadingId == fmt.Sprint(otid) && r.MessageId != "" {
					state = "accepted"
					provider = r.MessageId
				}
			}
		}
		return
	}
	jid, err := waTypes.ParseJID(cmd.Thread)
	if err != nil || (jid.Server != waTypes.MessengerServer && jid.Server != waTypes.GroupServer) || targetKind(jid) != cmd.ThreadKind {
		return
	}
	if !p.client.IsConnected() {
		return
	}
	message := &waConsumerApplication.ConsumerApplication{Payload: &waConsumerApplication.ConsumerApplication_Payload{Payload: &waConsumerApplication.ConsumerApplication_Payload_Content{Content: &waConsumerApplication.ConsumerApplication_Content{Content: &waConsumerApplication.ConsumerApplication_Content_MessageText{MessageText: &waCommon.MessageText{Text: proto.String(cmd.Body)}}}}}}
	state = "unknown"
	response, err := p.client.SendFBMessage(sendCtx, jid, message, nil)
	p.checkpoint()
	if err == nil && response.ID != "" {
		state = "accepted"
		provider = string(response.ID)
	}
}
