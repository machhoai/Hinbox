package main

import (
	"context"
	"net/http"
	"strings"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/types"
)

type productContact struct {
	SourceID    string `json:"sourceId"`
	DisplayName string `json:"displayName"`
	ProfileName string `json:"profileName"`
}

func (reader *friendRequestReader) friends(ctx context.Context, client *messagix.Client) ([]productContact, error) {
	reader.mu.Lock()
	defer reader.mu.Unlock()
	transport := client.GetHTTP()
	response, body, err := transport.MakeRequestOnceNoRedirect(ctx, "https://www.facebook.com/friends/list/", http.MethodGet, transport.BuildHeaders(true, true), nil, types.NONE)
	if err != nil || response == nil || response.StatusCode != http.StatusOK {
		return nil, errFriendRequests
	}
	connections := friendHTMLConnections(body)
	if connections["all_friends"] == nil {
		return nil, errFriendRequests
	}
	documents := make(map[string]string)
	discoverFriendDocuments(ctx, body, make(map[string]struct{}), documents, nil)
	name := "FriendingCometFriendsListPaginationQuery"
	return collectMessengerFriends(ctx, connections["all_friends"], func(cursor string) (map[string]any, error) {
		result, err := fetchFriendRequestPage(ctx, transport, name, documents[name], map[string]any{"count": 20, "cursor": cursor, "name": nil, "scale": 1})
		return result["all_friends"], err
	})
}

func collectMessengerFriends(ctx context.Context, first map[string]any, next func(string) (map[string]any, error)) ([]productContact, error) {
	result := make([]productContact, 0)
	ids, cursors := make(map[string]bool), make(map[string]bool)
	page := first
	for count := 0; count < 250; count++ {
		if ctx.Err() != nil || page == nil {
			return nil, errFriendRequests
		}
		rows, ok := page["edges"].([]any)
		if !ok || len(rows) > 200 {
			return nil, errFriendRequests
		}
		for _, entry := range rows {
			edge, ok := entry.(map[string]any)
			if !ok {
				return nil, errFriendRequests
			}
			row, ok := edge["node"].(map[string]any)
			if !ok {
				return nil, errFriendRequests
			}
			// RestrictedUser IDs are opaque and cannot address a Messenger peer.
			if row["__typename"] == "RestrictedUser" {
				continue
			}
			id, _ := row["id"].(string)
			name, _ := row["name"].(string)
			if row["__typename"] != "User" || row["friendship_status"] != "ARE_FRIENDS" || !friendSourceID.MatchString(id) || ids[id] || strings.TrimSpace(name) == "" || len(name) > 4096 || len(result) >= 5000 {
				return nil, errFriendRequests
			}
			ids[id] = true
			result = append(result, productContact{SourceID: id, DisplayName: name})
		}
		info, _ := page["page_info"].(map[string]any)
		more, known := info["has_next_page"].(bool)
		if !known {
			return nil, errFriendRequests
		}
		if !more {
			return result, nil
		}
		cursor, _ := info["end_cursor"].(string)
		if cursor == "" || len(cursor) > 16384 || cursors[cursor] || len(rows) == 0 {
			return nil, errFriendRequests
		}
		cursors[cursor] = true
		var err error
		page, err = next(cursor)
		if err != nil {
			return nil, err
		}
	}
	return nil, errFriendRequests
}

func (h *productHost) contacts(ctx context.Context, client *messagix.Client, cmd productCommand) {
	if !friendRequestUUID.MatchString(cmd.AvatarRequest) {
		return
	}
	request, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	contacts, err := h.friendRequestReader.friends(request, client)
	if ctx.Err() != nil {
		return
	}
	if err != nil {
		h.commit("contacts_page", map[string]any{"requestId": cmd.AvatarRequest, "page": 1, "contacts": []productContact{}, "done": true, "errorCode": "request_failed"})
		return
	}
	for offset, page := 0, 1; offset <= len(contacts); offset, page = offset+200, page+1 {
		end := min(offset+200, len(contacts))
		done := end-offset < 200
		h.commit("contacts_page", map[string]any{"requestId": cmd.AvatarRequest, "page": page, "contacts": contacts[offset:end], "done": done, "errorCode": nil})
		if done {
			return
		}
	}
}
