package main

import (
	"strconv"
	"strings"
	"unicode"

	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	waTypes "go.mau.fi/whatsmeow/types"
)

type productMember struct {
	ThreadID string  `json:"threadId"`
	Kind     string  `json:"kind"`
	SourceID string  `json:"sourceId"`
	Name     string  `json:"name"`
	Nickname *string `json:"nickname"`
	Removed  bool    `json:"removed"`
}

func (h *productHost) memberRows(data *table.LSTable) []productMember {
	h.catalog.mutex.Lock()
	defer h.catalog.mutex.Unlock()
	var rows []productMember
	appendMember := func(threadID, contactID int64, nickname *string, removed bool) {
		thread, ok := h.catalog.threads[threadID]
		if !ok || threadID <= 0 || contactID <= 0 {
			return
		}
		kind := "user"
		target := strconv.FormatInt(threadID, 10)
		switch thread.Type {
		case table.ONE_TO_ONE:
		case table.GROUP_THREAD:
			kind = "group"
		case table.ENCRYPTED_OVER_WA_ONE_TO_ONE, table.ENCRYPTED_OVER_WA_GROUP:
			if thread.JID <= 0 {
				return
			}
			server := waTypes.MessengerServer
			if !thread.Type.IsOneToOne() {
				kind = "group"
				server = waTypes.GroupServer
			}
			target = waTypes.NewJID(strconv.FormatInt(thread.JID, 10), server).String()
		default:
			return
		}
		name := strings.TrimSpace(h.catalog.contacts[contactID])
		if len(name) > 1024 || strings.ContainsFunc(name, unicode.IsControl) {
			name = ""
		}
		row := productMember{ThreadID: target, Kind: kind, SourceID: strconv.FormatInt(contactID, 10), Name: name, Removed: removed}
		if nickname != nil && len(*nickname) <= 1024 && !strings.ContainsFunc(*nickname, unicode.IsControl) {
			value := strings.TrimSpace(*nickname)
			row.Nickname = &value
		}
		rows = append(rows, row)
	}
	for _, member := range data.LSAddParticipantIdToGroupThread {
		appendMember(member.ThreadKey, member.ContactId, participantNickname(member.Nickname), false)
	}
	for _, member := range data.LSRemoveParticipantFromThread {
		appendMember(member.ThreadKey, member.ParticipantId, nil, true)
	}
	return rows
}

func participantNickname(value any) *string {
	switch value := value.(type) {
	case *string:
		return value
	case string:
		// Plain builds of the pinned checkout cannot distinguish absent and empty.
		if value != "" {
			return &value
		}
	}
	return nil
}

func (h *productHost) publishMembers(data *table.LSTable) {
	rows := h.memberRows(data)
	for i := 0; i < len(rows); i += 100 {
		h.commit("conversation_member_updates", map[string]any{"members": rows[i:min(i+100, len(rows))]})
	}
}
