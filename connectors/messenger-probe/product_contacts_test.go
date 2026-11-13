package main

import (
	"context"
	"testing"
)

func friendsTestPage(id string, more bool, cursor string) map[string]any {
	p := requestTestPage(id, more, cursor)
	row := p["edges"].([]any)[0].(map[string]any)["node"].(map[string]any)
	row["__typename"] = "User"
	row["friendship_status"] = "ARE_FRIENDS"
	return p
}

func TestMessengerFriendsExhaustionAndRestrictedProfiles(t *testing.T) {
	first := friendsTestPage("100", true, "next")
	first["edges"] = append(first["edges"].([]any), map[string]any{"node": map[string]any{"__typename": "RestrictedUser", "id": "opaque"}})
	rows, err := collectMessengerFriends(context.Background(), first, func(cursor string) (map[string]any, error) {
		if cursor != "next" {
			t.Fatal("wrong cursor")
		}
		return friendsTestPage("200", false, ""), nil
	})
	if err != nil || len(rows) != 2 || rows[1].SourceID != "200" {
		t.Fatal("readable friends were not retained")
	}
	for name, next := range map[string]func(string) (map[string]any, error){
		"partial_error": func(string) (map[string]any, error) { return nil, errFriendRequests },
		"duplicate":     func(string) (map[string]any, error) { return friendsTestPage("100", false, ""), nil },
		"bad_id":        func(string) (map[string]any, error) { return friendsTestPage("opaque", false, ""), nil },
		"repeat_cursor": func(string) (map[string]any, error) { return friendsTestPage("200", true, "next"), nil },
		"unknown_completion": func(string) (map[string]any, error) {
			p := friendsTestPage("200", false, "")
			delete(p, "page_info")
			return p, nil
		},
		"non_friend": func(string) (map[string]any, error) {
			p := friendsTestPage("200", false, "")
			p["edges"].([]any)[0].(map[string]any)["node"].(map[string]any)["friendship_status"] = "CAN_REQUEST"
			return p, nil
		},
	} {
		t.Run(name, func(t *testing.T) {
			rows, err := collectMessengerFriends(context.Background(), first, next)
			if err == nil || rows != nil {
				t.Fatal("invalid partial list accepted")
			}
		})
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if rows, err := collectMessengerFriends(ctx, first, nil); err == nil || rows != nil {
		t.Fatal("cancelled collection accepted")
	}
}
