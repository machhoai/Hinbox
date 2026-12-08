package main

// G2 uses the pinned protocol implementation with its own private transport.
// G0 evidence and sessions are never imported into this mode.
import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/rs/zerolog"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/cookies"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"go.mau.fi/mautrix-meta/pkg/messagix/methods"
	"go.mau.fi/mautrix-meta/pkg/messagix/securehistory"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/mautrix-meta/pkg/messagix/types"
	"go.mau.fi/util/exhttp"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waConsumerApplication"
	"go.mau.fi/whatsmeow/proto/waMsgApplication"
	waTypes "go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
	"io"
	"os"
	"sort"
	"strconv"
	"sync"
	"sync/atomic"
	"time"
)

func sessionRejected(err error) bool {
	return errors.Is(err, httpclient.ErrTokenInvalidated) ||
		errors.Is(err, httpclient.ErrChallengeRequired) ||
		errors.Is(err, httpclient.ErrCheckpointRequired) ||
		errors.Is(err, httpclient.ErrConsentRequired) ||
		errors.Is(err, httpclient.ErrAccountSuspended)
}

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
	protocol            io.Writer
	memberUpdates       bool
	friendRequestReader friendRequestReader
	catchup             chan struct{}
	catchingUp          atomic.Bool
	catchupScheduled    atomic.Bool
	monthStarted        atomic.Bool
	restoringHistory    atomic.Bool
	archiveMutex        sync.Mutex
	catchupMutex        sync.Mutex
	fetchWebHistory     func(context.Context, socket.Task) (*table.LSTable, error)
	writer              func(map[string]any)
	events              atomic.Uint64
	decrypted           atomic.Uint64
	failures            atomic.Uint64
	backfill            sync.Map
	messageThreads      sync.Map
	operations          sync.Map
	refreshMutex        sync.Mutex
	recentRefresh       map[string]*time.Timer
	output              sync.Mutex
	inventoryMutex      sync.Mutex
	publishedThreads    map[string]productConversation
	historyProgress     map[string]int64
	checkpoint          sync.Mutex
	revision            uint64
	acks                sync.Map
	ctx                 context.Context
	catalog             *threadCatalog
}

func (h *productHost) write(v map[string]any) {
	h.output.Lock()
	defer h.output.Unlock()
	v["version"] = 2
	if h.writer != nil {
		h.writer(v)
		return
	}
	_ = json.NewEncoder(h.protocol).Encode(v)
}

func productTiming(stage string, started time.Time) {
	fmt.Fprintf(os.Stderr, "hinbox_perf %s %d\n", stage, time.Since(started).Milliseconds())
}

func (h *productHost) startBootstrap(data *table.LSTable) <-chan struct{} {
	// Publish routing metadata before starting either transport.
	h.catalog.observe(data)
	done := make(chan struct{})
	go func() {
		started := time.Now()
		h.open(data, true)
		if data != nil {
			h.publishConversationMutes(data, false)
		}
		productTiming("bootstrap_ingest", started)
		close(done)
	}()
	return done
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
	if code := historyRestoreStatus(v); code != "" {
		h.write(map[string]any{"kind": "status", "phase": "connected", "code": code})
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
		select {
		case h.catchup <- struct{}{}:
		default:
		}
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
		h.commit("checkpoint", map[string]any{"revision": h.revision, "payload": map[string]any{"cookies": v["cookies"], "deviceStore": v["deviceStore"], "historyDevice": v["historyDevice"], "historyProgress": h.historyProgress}})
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
	if !historical && len(data.LSUpdateThreadTheme) > 0 {
		h.themeChanges(data)
	}
	h.avatarChanges(data)
	if h.memberUpdates {
		h.publishMembers(data)
	}
	if len(data.LSDeleteThenInsertThread)+len(data.LSUpdateOrInsertThread)+len(data.LSVerifyHybridThreadExists)+len(data.LSUpdateThreadAuthorityAndMappingWithOTIDFromJID)+len(data.LSDeleteThenInsertContact) > 0 {
		h.inventory()
	}
	if !historical {
		h.publishConversationMutes(data, true)
	}
	rows := append([]*table.LSInsertMessage{}, data.LSInsertMessage...)
	for _, r := range data.LSUpsertMessage {
		rows = append(rows, r.ToInsert())
	}
	batch := make([]map[string]any, 0, 20)
	batchBytes := 0
	linkPreviews := indexWebPreviews(data)
	flush := func() {
		if len(batch) > 0 {
			h.commit("rich_messages", map[string]any{"messages": batch})
			batch = make([]map[string]any, 0, 20)
			batchBytes = 0
		}
	}
	for _, m := range rows {
		h.catalog.mutex.Lock()
		thread, ok := h.catalog.threads[m.ThreadKey]
		name := h.title(thread)
		sender := h.catalog.contacts[m.SenderId]
		if sender == "" {
			sender = "Thành viên"
		}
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
		stickerID := m.StickerId
		if stickerID == 0 {
			for _, attachment := range data.LSInsertStickerAttachment {
				if attachment.MessageId == m.MessageId && attachment.TargetId > 0 {
					stickerID = attachment.TargetId
					break
				}
			}
		}
		_, backfilling := h.backfill.Load(m.ThreadKey)
		attachments := openAttachments(data, m.MessageId, 0)
		if len(attachments) > 0 {
			content = attachments[0].Kind
			if m.Text == "" {
				body = mediaLabel(content)
			}
		}
		if stickerID > 0 {
			content = "sticker"
			if m.Text == "" {
				body = mediaLabel(content)
			}
		}
		context := map[string]any{"sender": fmt.Sprint(m.SenderId), "self": m.SenderId == h.catalog.selfID, "stickerId": stickerID}
		if m.IsAdminMessage && m.Text != "" {
			content, body = "system", m.Text
		} else if !m.IsAdminMessage {
			previews, thumbs := linkPreviews[webMessageKey{m.ThreadKey, m.MessageId}].previews(20 - len(attachments))
			if len(previews) > 0 {
				context["linkPreviews"] = previews
				attachments = append(attachments, thumbs...)
				if content == "unsupported" {
					content, body = "text", previews[0].URL
				}
			}
		}
		if kind == "group" && content == "text" {
			mentions := webReceivedMentions(body, socket.MentionData{MentionIDs: m.MentionIds, MentionOffsets: m.MentionOffsets, MentionLengths: m.MentionLengths, MentionTypes: m.MentionTypes}, m.ThreadKey)
			if len(mentions) > 0 {
				context["mentions"] = mentions
			}
		}
		row := h.richMessageRow(fmt.Sprint(m.ThreadKey), m.MessageId, kind, name, body, content, m.TimestampMs, m.SenderId == h.catalog.selfID, historical || backfilling, sender, context, attachments, m.ReplySourceId)
		if row != nil {
			encoded, err := json.Marshal(row)
			if err != nil {
				os.Exit(1)
			}
			// A valid single rich message can contain many large media descriptors.
			// Bound batches by bytes as well as rows to stay below the host frame limit.
			if batchBytes+len(encoded) > 512*1024 {
				flush()
			}
			batch = append(batch, row)
			batchBytes += len(encoded)
			if len(batch) == cap(batch) {
				flush()
			}
		}
	}
	flush()
	h.openPatches(data)
	h.openReceipts(data)
}

// The web transport can report encrypted thread activity without the message body.
func (h *productHost) encryptedHistoryTargets(data *table.LSTable, connectedSince int64) []waTypes.JID {
	keys := make(map[int64]struct{})
	for _, row := range data.LSDeleteThenInsertThread {
		if row.LastActivityTimestampMs >= connectedSince {
			keys[row.ThreadKey] = struct{}{}
		}
	}
	for _, row := range data.LSUpdateOrInsertThread {
		if row.LastActivityTimestampMs >= connectedSince {
			keys[row.ThreadKey] = struct{}{}
		}
	}
	for _, row := range data.LSRefreshLastActivityTimestamp {
		keys[row.ThreadKey] = struct{}{}
	}
	for _, row := range data.LSBumpThread {
		keys[row.ThreadKey] = struct{}{}
	}
	for _, row := range data.LSUpdateThreadSnippet {
		keys[row.ThreadKey] = struct{}{}
	}
	for _, row := range data.LSUpdateThreadSnippetFromLastMessage {
		keys[row.ThreadKey] = struct{}{}
	}
	for _, row := range data.LSUpdateThreadSnippetFromLastMessageV2 {
		keys[row.ThreadKey] = struct{}{}
	}
	for _, row := range data.LSInsertMessage {
		keys[row.ThreadKey] = struct{}{}
	}
	for _, row := range data.LSUpsertMessage {
		keys[row.ThreadKey] = struct{}{}
	}
	if len(keys) == 0 {
		return nil
	}
	h.catalog.mutex.Lock()
	defer h.catalog.mutex.Unlock()
	var targets []waTypes.JID
	seen := make(map[waTypes.JID]struct{})
	for key := range keys {
		thread := h.catalog.threads[key]
		if !thread.Type.IsWhatsApp() || thread.JID <= 0 {
			continue
		}
		server := waTypes.MessengerServer
		if !thread.Type.IsOneToOne() {
			server = waTypes.GroupServer
		}
		target := waTypes.NewJID(strconv.FormatInt(thread.JID, 10), server)
		if _, exists := seen[target]; !exists {
			seen[target] = struct{}{}
			targets = append(targets, target)
		}
	}
	return targets
}

type productConversation struct {
	ThreadID   string `json:"threadId"`
	Kind       string `json:"kind"`
	Title      string `json:"title"`
	SourceTime int64  `json:"sourceTime"`
	Preview    string `json:"preview"`
}

func (h *productHost) inventory() {
	h.inventoryMutex.Lock()
	defer h.inventoryMutex.Unlock()
	if h.publishedThreads == nil {
		h.publishedThreads = make(map[string]productConversation)
	}
	h.catalog.mutex.Lock()
	rows := []productConversation{}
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
		row := productConversation{ThreadID: id, Kind: kind, Title: h.title(thread), SourceTime: thread.Activity, Preview: thread.Snippet}
		if previous, ok := h.publishedThreads[id]; !ok || previous != row {
			rows = append(rows, row)
		}
	}
	h.catalog.mutex.Unlock()
	for i := 0; i < len(rows); i += 100 {
		end := i + 100
		if end > len(rows) {
			end = len(rows)
		}
		h.commit("conversations", map[string]any{"conversations": rows[i:end]})
		for _, row := range rows[i:end] {
			h.publishedThreads[row.ThreadID] = row
		}
	}
}
func (h *productHost) message(thread, id, kind, title, body, content string, ts int64, self, historical bool, sender ...string) {
	if id == "" || ts <= 0 || len(body) > 32000 {
		return
	}
	senderName := ""
	if len(sender) > 0 {
		senderName = sender[0]
	}
	h.commit("messages", map[string]any{"messages": []map[string]any{{"threadId": thread, "sourceId": id, "kind": kind, "title": title, "body": body, "contentType": content, "sourceTime": ts, "selfSent": self, "historical": historical, "senderName": senderName}}})
}
func (h *productHost) encrypted(evt *events.FBMessage) { h.encryptedRich(evt) }

type productCommand struct {
	MuteExpiresAt   int64            `json:"muteExpiresAt"`
	Direction       string           `json:"direction"`
	AvatarSource    string           `json:"sourceId"`
	AvatarScope     string           `json:"scope"`
	AvatarRequest   string           `json:"requestId"`
	ThroughTime     int64            `json:"throughTime"`
	ReadMessages    []productRead    `json:"readMessages"`
	CreatedAt       int64            `json:"createdAt"`
	Files           []productFile    `json:"files"`
	OperationID     string           `json:"operationId"`
	Operation       string           `json:"operation"`
	TargetMessageID string           `json:"targetMessageId"`
	AttachmentKey   string           `json:"attachmentKey"`
	MediaTime       int64            `json:"mediaTime"`
	AttachmentKind  string           `json:"attachmentKind"`
	Context         json.RawMessage  `json:"context"`
	Descriptor      json.RawMessage  `json:"descriptor"`
	Destination     string           `json:"destination"`
	ThumbnailPath   string           `json:"thumbnailPath"`
	File            productFile      `json:"file"`
	Hold            bool             `json:"hold"`
	Version         int              `json:"version"`
	Kind            string           `json:"kind"`
	ID              string           `json:"id"`
	Thread          string           `json:"threadId"`
	ThreadKind      string           `json:"threadKind"`
	Body            string           `json:"body"`
	Mentions        []productMention `json:"mentions"`
	PIN             string           `json:"pin"`
	Before          int64            `json:"before"`
	BeforeID        string           `json:"beforeId"`
	Since           int64            `json:"-"`
	Deadline        time.Time        `json:"-"`
	Quiet           bool             `json:"-"`
}

func runProduct() {
	// Keep dependency prints out of the private JSON protocol.
	protocol := os.Stdout
	discard, err := os.OpenFile(os.DevNull, os.O_WRONLY, 0)
	if err != nil {
		return
	}
	os.Stdout = discard
	defer discard.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 4096), 8*1024*1024)
	if !scanner.Scan() {
		return
	}
	var start struct {
		Version       int    `json:"version"`
		Kind          string `json:"kind"`
		Revision      uint64 `json:"revision"`
		MemberUpdates bool   `json:"conversationMemberUpdates"`
		Session       struct {
			Cookies         map[cookies.MetaCookieName]string `json:"cookies"`
			DeviceStore     []byte                            `json:"deviceStore"`
			History         *securehistory.Device             `json:"historyDevice"`
			HistoryProgress map[string]int64                  `json:"historyProgress"`
		} `json:"session"`
	}
	if json.Unmarshal(scanner.Bytes(), &start) != nil || start.Version != 2 || start.Kind != "start" {
		return
	}
	h := &productHost{protocol: protocol, ctx: ctx, revision: start.Revision, catalog: newCatalog(), catchup: make(chan struct{}, 1), historyProgress: start.Session.HistoryProgress}
	h.memberUpdates = start.MemberUpdates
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
		h.write(map[string]any{"kind": "status", "phase": "auth_required"})
		return
	}
	gate := newFaultDialer()
	client := messagix.NewClient(jar, zerolog.Nop(), &messagix.Config{ClientSettings: exhttp.SensibleClientSettings.WithDial(gate.DialContext)})
	defer client.Disconnect()
	authCtx, authCancel := context.WithTimeout(ctx, 60*time.Second)
	authStarted := time.Now()
	account, data, err := client.LoadMessagesPage(authCtx)
	productTiming("bootstrap_load", authStarted)
	authCancel()
	if err != nil {
		if sessionRejected(err) {
			h.write(map[string]any{"kind": "status", "phase": "auth_required"})
		}
		return
	}
	name := "Messenger"
	if account != nil {
		name = account.GetName()
	}
	h.catalog.selfID = jar.GetUserID()
	checkpointStarted := time.Now()
	h.checkpoint.Lock()
	h.revision++
	h.commit("checkpoint", map[string]any{"revision": h.revision, "payload": map[string]any{"cookies": jar.GetAll(), "deviceStore": start.Session.DeviceStore, "historyDevice": start.Session.History, "historyProgress": h.historyProgress}})
	h.checkpoint.Unlock()
	productTiming("session_checkpoint", checkpointStarted)
	h.commit("account", map[string]any{"sourceId": fmt.Sprint(jar.GetUserID()), "displayName": name})
	// Routing metadata is available before either transport starts receiving events.
	// Persist the initial messages concurrently with E2EE registration/connection.
	bootstrapDone := h.startBootstrap(data)
	recentHistory := make(chan []waTypes.JID, 8)
	connectedSince := time.Now().UnixMilli()
	client.SetEventHandler(func(_ context.Context, evt any) {
		if rows, ok := evt.(*table.LSTable); ok {
			select {
			case <-bootstrapDone:
			case <-ctx.Done():
				return
			}
			h.open(rows, false)
			if targets := h.encryptedHistoryTargets(rows, connectedSince); len(targets) > 0 {
				select {
				case recentHistory <- targets:
				case <-ctx.Done():
				}
			}
		}
	})
	go func() {
		if err := client.Connect(ctx); err != nil {
			if sessionRejected(err) {
				h.write(map[string]any{"kind": "status", "phase": "auth_required"})
			}
			cancel()
		}
	}()
	e2eeStarted := time.Now()
	encrypted, err := startEncrypted(ctx, client, jar.GetUserID(), start.Session.DeviceStore, start.Session.History, gate, func(p *encryptedProbe) {
		p.client.AddEventHandler(func(value any) {
			switch evt := value.(type) {
			case *events.Receipt:
				h.encryptedReceipt(evt)
			case *events.FBMessage:
				p.checkpoint()
				h.encrypted(evt)
			}
		})
	})
	productTiming("e2ee_init", e2eeStarted)
	if err != nil {
		// Conversation settings use the web connection, including for E2EE chats.
		if client.WaitUntilCanSendMessages(ctx, 12*time.Second) != nil {
			return
		}
	} else {
		defer encrypted.close()
	}
	history := "partial"
	if encrypted != nil && start.Session.History != nil && start.Session.History.ID != "" {
		history = "ready"
		h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_restore_ready"})
	}
	h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_background_loading"})
	var bootstrapReady <-chan struct{} = bootstrapDone
	for {
		select {
		case <-ctx.Done():
			return
		case targets := <-recentHistory:
			if encrypted != nil {
				for _, target := range targets {
					h.refreshRecentHistory(encrypted, target)
				}
			}
		case <-bootstrapReady:
			bootstrapReady = nil
			h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_" + history})
		case <-h.catchup:
			if encrypted != nil && h.catchupScheduled.CompareAndSwap(false, true) {
				go func() {
					defer h.catchupScheduled.Store(false)
					select {
					case <-bootstrapDone:
						if waitBackground(ctx, 2*time.Second) {
							h.catchUp(encrypted)
						}
					case <-ctx.Done():
					}
				}()
			}
		case cmd := <-commands:
			if cmd.Kind == "network_test" {
				gate.setOffline(true)
				h.write(map[string]any{"kind": "status", "phase": "connecting"})
				if cmd.Hold {
					continue
				}
				time.AfterFunc(45*time.Second, func() {
					gate.setOffline(false)
					client.ForceReconnect()
					if encrypted != nil && !encrypted.client.IsConnected() {
						_ = encrypted.client.Connect()
					}
				})
				continue
			}
			if cmd.Kind == "network_resume" {
				gate.setOffline(false)
				client.ForceReconnect()
				if encrypted != nil && !encrypted.client.IsConnected() {
					_ = encrypted.client.Connect()
				}
				continue
			}
			if cmd.Kind == "avatar" {
				go h.avatar(ctx, client, encrypted, gate, cmd)
			} else if cmd.Kind == "friend_requests_sync" {
				go h.friendRequests(ctx, client, cmd)
			} else if cmd.Kind == "contacts_sync" {
				go h.contacts(ctx, client, cmd)
			} else if cmd.Kind == "set_conversation_mute" {
				go h.setConversationMute(ctx, client, cmd)
			} else if cmd.Kind == "g3_operation" {
				operationCtx, cancelOperation := context.WithTimeout(ctx, 140*time.Second)
				h.operations.Store(cmd.ID, cancelOperation)
				go func(cmd productCommand) {
					defer cancelOperation()
					defer h.operations.Delete(cmd.ID)
					h.richOperation(operationCtx, client, encrypted, gate, cmd)
				}(cmd)
			} else if cmd.Kind == "cancel_operation" {
				if value, ok := h.operations.Load(cmd.OperationID); ok {
					value.(context.CancelFunc)()
				}
			} else if cmd.Kind == "send_text" {
				h.send(ctx, client, encrypted, cmd)
			} else if cmd.Kind == "restore_history" {
				if encrypted == nil {
					h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_restore_failed"})
				} else if h.restoringHistory.CompareAndSwap(false, true) {
					pin := cmd.PIN
					h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_restore_loading"})
					go func() {
						defer h.restoringHistory.Store(false)
						encrypted.restoreHistory(pin)
						pin = ""
						h.catchUp(encrypted)
					}()
				}
				cmd.PIN = ""
			} else if cmd.Kind == "history" {
				go h.archive(encrypted, cmd)
			} else if cmd.Kind == "refresh_recent_history" {
				target, err := waTypes.ParseJID(cmd.Thread)
				if encrypted != nil && err == nil && target.User != "" && (target.Server == waTypes.MessengerServer || target.Server == waTypes.GroupServer) {
					h.refreshRecentHistory(encrypted, target)
				}
			} else {
				return
			}
		}
	}
}

// Refresh the latest encrypted page on connect/reconnect. The socket does not
// consistently replay self-sent messages from another device. Durable database
// source keys make this read-only replay safe. Deep history stays user-paged.
func (h *productHost) catchUp(p *encryptedProbe) {
	if !h.catchupMutex.TryLock() {
		return
	}
	defer h.catchupMutex.Unlock()
	started := time.Now()
	defer func() { productTiming("history_background", started) }()
	p.historyMutex.Lock()
	available := p.history != nil && p.history.ID != ""
	p.historyMutex.Unlock()
	if !available {
		return
	}
	month := h.monthStarted.CompareAndSwap(false, true)
	h.catalog.mutex.Lock()
	threads := []conversation{}
	for _, thread := range h.catalog.threads {
		if month || (thread.Type.IsWhatsApp() && thread.JID != 0) {
			threads = append(threads, thread)
		}
	}
	h.catalog.mutex.Unlock()
	sort.Slice(threads, func(i, j int) bool { return threads[i].Activity > threads[j].Activity })
	complete := month || len(threads) <= 50
	if !month && len(threads) > 50 {
		threads = threads[:50]
	}
	h.catchingUp.Store(true)
	h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_background_loading"})
	defer func() {
		h.catchingUp.Store(false)
		state := "partial"
		if complete {
			state = "ready"
		}
		if month && !complete {
			h.monthStarted.Store(false)
		}
		h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_" + state})
	}()
	deadline := time.Now().Add(60 * time.Second)
	var since int64
	if month {
		deadline = time.Now().Add(30 * time.Minute)
		since = time.Now().AddDate(0, -1, 0).UnixMilli()
	}
	for _, thread := range threads {
		if time.Now().After(deadline) || p.ctx.Err() != nil {
			complete = false
			return
		}
		if !waitBackground(p.ctx, 100*time.Millisecond) {
			complete = false
			return
		}
		server := waTypes.MessengerServer
		if !thread.Type.IsOneToOne() {
			server = waTypes.GroupServer
		}
		target := waTypes.NewJID(fmt.Sprint(thread.JID), server)
		threadID := target.String()
		if !thread.Type.IsWhatsApp() {
			threadID = fmt.Sprint(thread.ID)
		}
		threadSince := since
		if month {
			threadSince = h.backgroundSince(threadID, since, started.UnixMilli())
		}
		if !h.archive(p, productCommand{Thread: threadID, Since: threadSince, Deadline: deadline}) {
			complete = false
		} else if month {
			h.checkpoint.Lock()
			if h.historyProgress == nil {
				h.historyProgress = make(map[string]int64)
			}
			h.historyProgress[threadID] = started.UnixMilli()
			h.checkpoint.Unlock()
			// Advance only after every message in this thread's range was acknowledged.
			p.checkpoint()
		}
	}
}

func (h *productHost) backgroundSince(thread string, monthStart, now int64) int64 {
	h.checkpoint.Lock()
	defer h.checkpoint.Unlock()
	through := h.historyProgress[thread]
	// Replay an overlap for timestamp ties and late delivery. Old profiles start at the month boundary.
	if through > monthStart+60000 && through <= now {
		return through - 60000
	}
	return monthStart
}

func waitBackground(ctx context.Context, delay time.Duration) bool {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-timer.C:
		return ctx.Err() == nil
	case <-ctx.Done():
		return false
	}
}

// Let a foreground history request acquire the archive lane between background pages.
// The caller keeps the existing lock/unlock discipline on every return path.
func (h *productHost) yieldArchive(ctx context.Context) bool {
	h.archiveMutex.Unlock()
	ready := waitBackground(ctx, 100*time.Millisecond)
	h.archiveMutex.Lock()
	return ready
}

func (h *productHost) archive(p *encryptedProbe, cmd productCommand) bool {
	h.archiveMutex.Lock()
	defer h.archiveMutex.Unlock()
	state := "partial"
	defer func() {
		if !cmd.Quiet && !h.catchingUp.Load() {
			h.write(map[string]any{"kind": "status", "phase": "connected", "code": "history_" + state})
		}
	}()
	if p == nil {
		return false
	}
	if id, err := strconv.ParseInt(cmd.Thread, 10, 64); err == nil {
		h.backfill.Store(id, true)
		defer h.backfill.Delete(id)
		for {
			if p.ctx.Err() != nil || (!cmd.Deadline.IsZero() && time.Now().After(cmd.Deadline)) {
				return false
			}
			ctx, cancel := context.WithTimeout(p.ctx, 30*time.Second)
			var task socket.Task = &socket.FetchMessagesTask{ThreadKey: id, Direction: 0, ReferenceTimestampMs: cmd.Before, ReferenceMessageId: cmd.BeforeID, SyncGroup: 1, Cursor: p.meta.GetCursor(1)}
			if cmd.BeforeID == "" {
				task = &socket.CreateThreadTask{ThreadFBID: id, SyncGroup: 1}
			}
			fetch := h.fetchWebHistory
			if fetch == nil {
				fetch = func(ctx context.Context, task socket.Task) (*table.LSTable, error) {
					return p.meta.ExecuteTasks(ctx, task)
				}
			}
			rows, err := fetch(ctx, task)
			cancel()
			if err != nil {
				return false
			}
			h.open(rows, true)
			if cmd.Since > 0 {
				oldest, oldestID := oldestWebMessage(rows, id)
				if oldest > cmd.Since && cmd.Before > 0 && oldest >= cmd.Before {
					return false
				}
				if oldest > cmd.Since && oldest > 0 && (cmd.Before == 0 || oldest < cmd.Before) {
					cmd.Before, cmd.BeforeID = oldest, oldestID
					if !h.yieldArchive(p.ctx) {
						return false
					}
					continue
				}
			}
			state = "ready"
			return true
		}
	}
	target, err := waTypes.ParseJID(cmd.Thread)
	if err != nil || (target.Server != waTypes.MessengerServer && target.Server != waTypes.GroupServer) {
		return false
	}
	p.historyMutex.Lock()
	device := p.history
	p.historyMutex.Unlock()
	if device == nil || device.ID == "" {
		return false
	}
	for {
		if p.ctx.Err() != nil || (!cmd.Deadline.IsZero() && time.Now().After(cmd.Deadline)) {
			return false
		}
		p.historyMutex.Lock()
		device = p.history
		p.historyMutex.Unlock()
		ctx, cancel := context.WithTimeout(p.ctx, 45*time.Second)
		before := cmd.Before
		if before <= 0 {
			before = time.Now().Add(time.Minute).UnixMilli()
		}
		pageSize := 100
		if cmd.Quiet {
			pageSize = 30
		}
		page, err := p.meta.GetSecureHistoryClient().FetchMessages(ctx, device, target.User, true, before, pageSize)
		if err != nil {
			cancel()
			return false
		}
		if page == nil || page.Exception != nil || page.DeleteMailbox {
			cancel()
			return false
		}
		updated, err := device.WithEpochs(page.Epochs)
		if err != nil {
			cancel()
			return false
		}
		p.historyMutex.Lock()
		p.history = updated
		p.historyMutex.Unlock()
		p.checkpoint()
		rows := page.Decrypt(ctx, updated, target.User, p.meta.GetCookies().GetUserID(), target.Server == waTypes.GroupServer)
		cancel()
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
			meta := r.Message.Message.GetMetadata()
			senderID := meta.GetSenderID()
			sender := waTypes.NewJID(senderID, waTypes.MessengerServer).String()
			self := senderID == fmt.Sprint(h.catalog.selfID)
			if admin := r.Message.Message.GetMiTransportAdminMessage(); admin != nil {
				actor := h.senderName(sender)
				if self {
					actor = "Bạn"
				}
				body := messengerAdminText(admin.GetPayload(), actor, h.senderName)
				if body != "" {
					h.richMessage(target.String(), meta.GetMessageID(), targetKind(target), name, body, "system", r.Message.TimestampMS, self, true, actor, map[string]any{"sender": sender}, nil, "")
				}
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
			if revoke := decoded.GetConsumerApplication().GetPayload().GetApplicationData().GetRevoke(); revoke != nil {
				h.commit("patches", map[string]any{"patches": []productPatch{{Thread: target.String(), Kind: targetKind(target), Source: revoke.GetKey().GetID(), Operation: "recall", Timestamp: r.Message.TimestampMS}}})
				continue
			}
			h.encryptedMessage(&decoded, target, meta.GetMessageID(), name, r.Message.TimestampMS, self, true, sender)
		}
		if next, more := nextMonthPage(page, before, cmd.Since); more {
			cmd.Before = next
			if !h.yieldArchive(p.ctx) {
				return false
			}
			continue
		}
		if cmd.Since > 0 && page.Range != nil && page.Range.HasMoreBefore != nil && *page.Range.HasMoreBefore && (page.Range.Before <= 0 || page.Range.Before >= before) {
			return false
		}
		state = "ready"
		return true
	}
}
func (h *productHost) send(ctx context.Context, client *messagix.Client, p *encryptedProbe, cmd productCommand) {
	state := "failed"
	var provider any
	defer func() {
		h.write(map[string]any{"kind": "send_result", "id": cmd.ID, "state": state, "providerId": provider})
	}()
	if cmd.Body == "" || len(cmd.Body) > 32000 || (cmd.ThreadKind != "user" && cmd.ThreadKind != "group") || (len(cmd.Mentions) > 0 && cmd.ThreadKind != "group") {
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
		mentionData, valid := webTextMentions(cmd.Body, cmd.Mentions, id, h.catalog.selfID)
		if !valid || (len(cmd.Mentions) > 0 && thread.Type != table.GROUP_THREAD) {
			return
		}
		if client.WaitUntilCanSendMessages(sendCtx, 10*time.Second) != nil {
			return
		}
		otid := methods.GenerateEpochID()
		state = "unknown"
		response, err := client.ExecuteTasks(sendCtx, &socket.SendMessageTask{ThreadId: id, Otid: otid, Text: cmd.Body, MentionData: mentionData, Source: table.MESSENGER_INBOX_IN_THREAD, InitiatingSource: table.FACEBOOK_INBOX, SendType: table.TEXT, SyncGroup: 1})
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
	if p == nil || !p.client.IsConnected() {
		return
	}
	text, valid := encryptedTextMentions(cmd.Body, cmd.Mentions, h.catalog.selfID)
	if !valid {
		return
	}
	message := &waConsumerApplication.ConsumerApplication{Payload: &waConsumerApplication.ConsumerApplication_Payload{Payload: &waConsumerApplication.ConsumerApplication_Payload_Content{Content: &waConsumerApplication.ConsumerApplication_Content{Content: &waConsumerApplication.ConsumerApplication_Content_MessageText{MessageText: text}}}}}
	state = "unknown"
	response, err := p.client.SendFBMessage(sendCtx, jid, message, nil)
	p.checkpoint()
	if response.ID != "" {
		provider = string(response.ID)
		if err == nil {
			state = "accepted"
			h.refreshRecentHistory(p, jid)
		}
	}
}
