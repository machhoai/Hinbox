package main

import (
	"context"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

// The probe emits counts only. A returned row is evidence of a relationship,
// while the two limit samples cannot establish completeness or pagination.
func probeFriendContacts(ctx context.Context, client *messagix.Client, self int64) {
	client.SetEventHandler(func(context.Context, any) {})
	defer client.Disconnect()
	go func() { _ = client.Connect(ctx) }()
	if err := client.WaitUntilCanSendMessages(ctx, 20*time.Second); err != nil {
		emit(map[string]any{"event": "friend_contacts", "state": "connection_failed"})
		return
	}
	var first map[int64]table.ContactViewerRelationship
	var detailIDs []int64
	for _, limit := range []int64{20, 100} {
		request, cancel := context.WithTimeout(ctx, 15*time.Second)
		rows, err := client.ExecuteTasks(request, &socket.GetContactsTask{Limit: limit})
		cancel()
		result := map[string]any{"event": "friend_contacts", "limit": limit, "coverage": "unverified"}
		if err != nil || rows == nil {
			result["state"] = "request_failed"
			emit(result)
			continue
		}
		relations := make(map[int64]table.ContactViewerRelationship)
		conflicts := make(map[int64]struct{})
		observe := func(id int64, relation table.ContactViewerRelationship) {
			if id <= 0 || id == self {
				return
			}
			if existing, ok := relations[id]; ok && existing != relation {
				conflicts[id] = struct{}{}
			}
			relations[id] = relation
			if limit == 20 && len(detailIDs) < 3 {
				for _, sampled := range detailIDs {
					if sampled == id {
						return
					}
				}
				detailIDs = append(detailIDs, id)
			}
		}
		for _, row := range rows.LSDeleteThenInsertContact {
			observe(row.Id, row.ContactViewerRelationship)
		}
		for _, row := range rows.LSVerifyContactRowExists {
			observe(row.ContactId, row.ContactViewerRelationship)
		}
		friends, unknown, overlap := 0, 0, 0
		for id, relation := range relations {
			if _, conflict := conflicts[id]; !conflict {
				switch relation {
				case table.FACEBOOK_FRIEND:
					friends++
				case table.UNKNOWN_RELATIONSHIP:
					unknown++
				}
			}
			if _, found := first[id]; found {
				overlap++
			}
		}
		result["state"] = "returned"
		result["uniqueContacts"] = len(relations)
		result["explicitFriends"] = friends
		result["unknownRelationships"] = unknown
		result["conflictingRelationships"] = len(conflicts)
		result["insertRows"] = len(rows.LSDeleteThenInsertContact)
		result["verifyRows"] = len(rows.LSVerifyContactRowExists)
		if limit == 20 {
			first = relations
		} else if first != nil {
			result["overlapWithFirst"] = overlap
		}
		emit(result)
	}
	for _, id := range detailIDs {
		request, cancel := context.WithTimeout(ctx, 10*time.Second)
		rows, err := client.ExecuteTasks(request, &socket.GetContactsFullTask{ContactID: id})
		cancel()
		result := map[string]any{"event": "friend_contact_detail", "state": "request_failed"}
		if err == nil && rows != nil {
			result["state"] = "no_matching_row"
			for _, row := range rows.LSDeleteThenInsertContact {
				if row.Id == id {
					result["state"] = "returned"
					result["relationship"] = row.ContactViewerRelationship
					break
				}
			}
		}
		emit(result)
	}
}
