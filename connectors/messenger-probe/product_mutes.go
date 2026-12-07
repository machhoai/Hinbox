package main

import (
	"context"
	"strconv"
	"time"

	"github.com/google/uuid"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	waTypes "go.mau.fi/whatsmeow/types"
)

type productMuteUpdate struct {
	ThreadID   string `json:"threadId"`
	ThreadKind string `json:"threadKind"`
	ExpiresAt  int64  `json:"expiresAt"`
	IsUpdate   bool   `json:"isUpdate,omitempty"`
}

func messengerMuteIdentity(thread conversation) productMuteUpdate {
	switch thread.Type {
	case table.ONE_TO_ONE:
		return productMuteUpdate{ThreadID: strconv.FormatInt(thread.ID, 10), ThreadKind: "user"}
	case table.GROUP_THREAD:
		return productMuteUpdate{ThreadID: strconv.FormatInt(thread.ID, 10), ThreadKind: "group"}
	case table.ENCRYPTED_OVER_WA_ONE_TO_ONE:
		if thread.JID > 0 {
			return productMuteUpdate{ThreadID: waTypes.NewJID(strconv.FormatInt(thread.JID, 10), waTypes.MessengerServer).String(), ThreadKind: "user"}
		}
	case table.ENCRYPTED_OVER_WA_GROUP:
		if thread.JID > 0 {
			return productMuteUpdate{ThreadID: waTypes.NewJID(strconv.FormatInt(thread.JID, 10), waTypes.GroupServer).String(), ThreadKind: "group"}
		}
	}
	return productMuteUpdate{}
}

func (h *productHost) publishConversationMutes(data *table.LSTable, live bool) {
	rows := make(map[int64]muteProbeRow)
	changes := make(map[int64]bool)
	observeMuteRows(rows, data)
	for _, change := range data.LSUpdateThreadMuteSetting {
		rows[change.ThreadKey] = muteProbeRow{expires: change.MuteExpireTimeMS}
		changes[change.ThreadKey] = live
	}
	if len(rows) == 0 {
		return
	}
	updates := make([]productMuteUpdate, 0, len(rows))
	h.catalog.mutex.Lock()
	counts := make(map[productMuteUpdate]int)
	for _, thread := range h.catalog.threads {
		counts[messengerMuteIdentity(thread)]++
	}
	for key, row := range rows {
		update := messengerMuteIdentity(h.catalog.threads[key])
		if update.ThreadID == "" || counts[update] != 1 || row.expires < -1 || row.expires > 9_007_199_254_740_991 {
			continue
		}
		update.ExpiresAt = row.expires
		update.IsUpdate = changes[key]
		updates = append(updates, update)
	}
	h.catalog.mutex.Unlock()
	for i := 0; i < len(updates); i += 100 {
		h.commit("conversation_mutes", map[string]any{"complete": false, "updates": updates[i:min(i+100, len(updates))]})
	}
}

func (h *productHost) muteThreadRoute(command productCommand) (int64, int64) {
	h.catalog.mutex.Lock()
	defer h.catalog.mutex.Unlock()
	var found, syncGroup int64
	for key, thread := range h.catalog.threads {
		id := messengerMuteIdentity(thread)
		if id.ThreadID != command.Thread || id.ThreadKind != command.ThreadKind {
			continue
		}
		if found != 0 || key <= 0 {
			return 0, 0
		}
		found = key
		syncGroup = 1
		if thread.Type == table.ENCRYPTED_OVER_WA_ONE_TO_ONE {
			// Messenger Web uses sync group 95 for this operation, even when the
			// fetched conversation metadata contains a different sync group.
			syncGroup = 95
		}
	}
	return found, syncGroup
}

func (h *productHost) setConversationMute(ctx context.Context, client *messagix.Client, command productCommand) {
	if _, err := uuid.Parse(command.ID); err != nil {
		return
	}
	var confirmed *int64
	defer func() {
		h.commit("conversation_mute_result", map[string]any{"requestId": command.ID, "confirmedExpiry": confirmed})
	}()
	key, syncGroup := h.muteThreadRoute(command)
	expires := command.MuteExpiresAt
	now := time.Now().UnixMilli()
	if key <= 0 || expires < -1 || (expires > 0 && (expires <= now || expires > now+86_400_000)) {
		return
	}
	requestCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	reply, err := client.ExecuteTasks(requestCtx, &socket.MuteThreadTask{
		ThreadKey: key, MuteExpireTimeMS: expires, SyncGroup: syncGroup,
	})
	if err == nil && reply != nil {
		if observed, ok := muteResponseExpiry(reply, key); ok && matchingMuteExpiry(observed, expires) {
			confirmed = &observed
			return
		}
	}
	if syncGroup == 95 {
		// A successful request can return an empty table for this transport.
		if observed, ok := readMessengerPersonalMute(ctx, client, command, key); ok && matchingMuteExpiry(observed, expires) {
			confirmed = &observed
		}
	}
}

func matchingMuteExpiry(observed, requested int64) bool {
	return observed == requested || (observed > 0 && requested > 0 &&
		observed >= requested-2000 && observed <= requested+2000)
}

func readMessengerPersonalMute(ctx context.Context, client *messagix.Client, command productCommand, key int64) (int64, bool) {
	jid, err := waTypes.ParseJID(command.Thread)
	if err != nil || jid.Server != waTypes.MessengerServer {
		return 0, false
	}
	if id, err := strconv.ParseInt(jid.User, 10, 64); err != nil || id <= 0 || strconv.FormatInt(id, 10) != jid.User {
		return 0, false
	}
	requestCtx, cancel := context.WithTimeout(ctx, 7*time.Second)
	defer cancel()
	parser := httpclient.NewModuleParser(client, client.GetHTTP(), httpclient.NewConfigs(client))
	if parser.Load(requestCtx, "https://www.facebook.com/messages/e2ee/t/"+jid.User) != nil {
		return 0, false
	}
	catalog := newCatalog()
	catalog.observe(parser.LS)
	readback := &productHost{catalog: catalog}
	if observedKey, _ := readback.muteThreadRoute(command); observedKey != key {
		return 0, false
	}
	return muteResponseExpiry(parser.LS, key)
}

func muteResponseExpiry(reply *table.LSTable, key int64) (int64, bool) {
	var expiry int64
	var found bool
	for _, row := range reply.LSDeleteThenInsertThread {
		if row.ThreadKey == key {
			expiry, found = row.MuteExpireTimeMs, true
		}
	}
	for _, row := range reply.LSUpdateOrInsertThread {
		if row.ThreadKey == key {
			expiry, found = row.MuteExpireTimeMs, true
		}
	}
	for _, change := range reply.LSUpdateThreadMuteSetting {
		if change.ThreadKey == key {
			expiry, found = change.MuteExpireTimeMS, true
		}
	}
	return expiry, found
}
