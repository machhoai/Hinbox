package main

import (
	"context"
	"strconv"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	waTypes "go.mau.fi/whatsmeow/types"
)

// Read-only recipient check. Neither thread creation nor message APIs are used.
// Only aggregate evidence leaves the probe, never names or peer addresses.
func probeChatTargets(ctx context.Context, client *messagix.Client, bootstrap *table.LSTable) {
	request, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	friends, err := (&friendRequestReader{}).friends(request, client)
	if err != nil {
		emit(map[string]any{"event": "chat_targets", "state": "friends_failed"})
		return
	}
	catalog := newCatalog()
	catalog.observe(bootstrap)
	ordinary, encrypted := map[int64]bool{}, map[int64]bool{}
	for _, thread := range catalog.threads {
		if thread.Type == table.ONE_TO_ONE {
			ordinary[thread.ID] = true
		}
		if thread.Type == table.ENCRYPTED_OVER_WA_ONE_TO_ONE && thread.JID > 0 {
			encrypted[thread.JID] = true
		}
	}
	selected := map[string]productContact{}
	for _, friend := range friends {
		id, _ := strconv.ParseInt(friend.SourceID, 10, 64)
		category := "unlisted"
		if encrypted[id] {
			category = "encrypted"
		} else if ordinary[id] {
			category = "ordinary"
		}
		if _, found := selected[category]; !found {
			selected[category] = friend
		}
	}
	client.SetEventHandler(func(context.Context, any) {})
	defer client.Disconnect()
	go func() { _ = client.Connect(ctx) }()
	if client.WaitUntilCanSendMessages(ctx, 20*time.Second) != nil {
		emit(map[string]any{"event": "chat_targets", "state": "connection_failed"})
		return
	}
	for _, category := range []string{"ordinary", "encrypted", "unlisted"} {
		friend, exists := selected[category]
		result := map[string]any{"event": "chat_target", "state": category, "candidates": 0, "profileMatches": 0, "nameMatches": 0, "jidMatches": 0}
		if exists {
			result["candidates"] = 1
			id, _ := strconv.ParseInt(friend.SourceID, 10, 64)
			jid := waTypes.NewJID(friend.SourceID, waTypes.MessengerServer)
			if jid.String() == friend.SourceID+"@msgr" && jid.UserInt() == uint64(id) {
				result["jidMatches"] = 1
			}
			detail, stop := context.WithTimeout(ctx, 15*time.Second)
			rows, err := client.ExecuteTasks(detail, &socket.GetContactsFullTask{ContactID: id})
			stop()
			if err == nil && rows != nil {
				for _, row := range rows.LSDeleteThenInsertContact {
					if row.Id == id {
						result["profileMatches"] = 1
						if foldName(row.Name) == foldName(friend.DisplayName) {
							result["nameMatches"] = 1
						}
					}
				}
				for _, row := range rows.LSVerifyContactRowExists {
					if row.ContactId == id {
						result["profileMatches"] = 1
						if foldName(row.Name) == foldName(friend.DisplayName) {
							result["nameMatches"] = 1
						}
					}
				}
			}
		}
		emit(result)
	}
}
