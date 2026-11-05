package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/whatsmeow"
	waTypes "go.mau.fi/whatsmeow/types"
	"strconv"
	"strings"
	"time"
)

func avatarID(source string) int64 {
	if strings.Contains(source, "@") {
		jid, err := waTypes.ParseJID(source)
		if err != nil {
			return 0
		}
		source = jid.User
	}
	id, _ := strconv.ParseInt(source, 10, 64)
	return id
}

func (h *productHost) avatarURL(source, scope string) string {
	id := avatarID(source)
	h.catalog.mutex.Lock()
	defer h.catalog.mutex.Unlock()
	if scope == "user" {
		return h.catalog.avatars[id]
	}
	for _, t := range h.catalog.threads {
		if t.Type.IsOneToOne() {
			continue
		}
		// A numeric thread key and a JID user number are separate namespaces.
		if (!strings.Contains(source, "@") && t.ID == id) || (strings.Contains(source, "@") && t.JID == id) {
			return t.Avatar
		}
	}
	return ""
}

func (h *productHost) avatar(ctx context.Context, client *messagix.Client, encrypted *encryptedProbe, gate *faultDialer, cmd productCommand) {
	var result any
	clear := false
	errorCode := "missing_metadata"
	defer func() {
		var reason any
		if result == nil {
			reason = errorCode
		}
		h.write(map[string]any{"kind": "avatar_result", "id": cmd.ID, "requestId": cmd.AvatarRequest, "data": result, "clear": clear, "errorCode": reason})
	}()
	if avatarID(cmd.AvatarSource) <= 0 || (cmd.AvatarScope != "user" && cmd.AvatarScope != "group") {
		errorCode = "invalid_identity"
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	// Refresh public contact metadata on demand; no message sends/read receipts.
	if cmd.AvatarScope == "user" {
		if rows, err := client.ExecuteTasks(ctx, &socket.GetContactsFullTask{ContactID: avatarID(cmd.AvatarSource)}); err == nil {
			h.catalog.observe(rows)
			if rows != nil {
				for _, contact := range rows.LSDeleteThenInsertContact {
					if contact.Id == avatarID(cmd.AvatarSource) && contact.GetAvatarURL() == "" {
						clear = true
					}
				}
			}
		}
	}
	if cmd.AvatarScope == "group" && !strings.Contains(cmd.AvatarSource, "@") {
		if rows, err := client.ExecuteTasks(ctx, &socket.FetchAdditionalThreadData{ThreadKey: avatarID(cmd.AvatarSource)}); err == nil {
			h.catalog.observe(rows)
		}
	}
	raw := h.avatarURL(cmd.AvatarSource, cmd.AvatarScope)
	if raw != "" {
		errorCode = "download_failed"
	} else if clear {
		errorCode = "no_photo"
	}
	bytes, err := downloadOpenLimited(ctx, raw, gate, 2*1024*1024)
	if (err != nil || len(bytes) == 0) && strings.Contains(cmd.AvatarSource, "@") && encrypted != nil {
		if jid, e := waTypes.ParseJID(cmd.AvatarSource); e == nil {
			if picture, e := encrypted.client.GetProfilePictureInfo(ctx, jid, &whatsmeow.GetProfilePictureParams{Preview: true}); e == nil && picture != nil {
				bytes, err = downloadOpenLimited(ctx, picture.URL, gate, 2*1024*1024)
			}
		}
	}
	if err == nil && len(bytes) > 0 {
		result = base64.StdEncoding.EncodeToString(bytes)
	}
}

func (h *productHost) avatarChanges(data *table.LSTable) {
	identities := []map[string]string{}
	add := func(id int64, kind string) {
		identities = append(identities, map[string]string{"sourceId": fmt.Sprint(id), "kind": kind})
		server := waTypes.MessengerServer
		if kind == "group" {
			server = waTypes.GroupServer
		}
		identities = append(identities, map[string]string{"sourceId": waTypes.NewJID(fmt.Sprint(id), server).String(), "kind": kind})
	}
	for _, c := range data.LSDeleteThenInsertContact {
		add(c.Id, "user")
	}
	for _, c := range data.LSVerifyContactRowExists {
		add(c.ContactId, "user")
	}
	h.catalog.mutex.Lock()
	for _, t := range data.LSDeleteThenInsertThread {
		if !t.ThreadType.IsOneToOne() {
			add(t.ThreadKey, "group")
			if jid := h.catalog.threads[t.ThreadKey].JID; jid != 0 {
				add(jid, "group")
			}
		}
	}
	for _, t := range data.LSUpdateOrInsertThread {
		if !t.ThreadType.IsOneToOne() {
			add(t.ThreadKey, "group")
			if jid := h.catalog.threads[t.ThreadKey].JID; jid != 0 {
				add(jid, "group")
			}
		}
	}
	h.catalog.mutex.Unlock()
	for i := 0; i < len(identities); i += 200 {
		end := i + 200
		if end > len(identities) {
			end = len(identities)
		}
		h.write(map[string]any{"kind": "avatar_changed", "identities": identities[i:end]})
	}
}
