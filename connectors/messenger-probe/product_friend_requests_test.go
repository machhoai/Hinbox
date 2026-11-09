package main

import (
	"context"
	"testing"
)

func requestTestPage(id string, more bool, cursor string) map[string]any {
	return map[string]any{"edges": []any{map[string]any{"node": map[string]any{"id": id, "name": "Test profile"}}}, "page_info": map[string]any{"has_next_page": more, "end_cursor": cursor}}
}

func TestFriendRequestSnapshotRequiresSuccessfulExhaustion(t *testing.T) {
	first := requestTestPage("100", true, "next")
	first["count"] = float64(2)
	rows, err := collectFriendRequests(context.Background(), first, func(cursor string) (map[string]any, error) {
		if cursor != "next" {
			t.Fatal("wrong cursor")
		}
		return requestTestPage("200", false, ""), nil
	})
	if err != nil || len(rows) != 2 || rows[0].SourceID != "100" || rows[1].SourceID != "200" {
		t.Fatalf("valid snapshot failed: %v", err)
	}
	for name, next := range map[string]func(string) (map[string]any, error){
		"partial_error": func(string) (map[string]any, error) { return nil, errFriendRequests },
		"duplicate":     func(string) (map[string]any, error) { return requestTestPage("100", false, ""), nil },
		"bad_id":        func(string) (map[string]any, error) { return requestTestPage("200wrong", false, ""), nil },
		"repeat_cursor": func(string) (map[string]any, error) { return requestTestPage("200", true, "next"), nil },
		"unknown_completion": func(string) (map[string]any, error) {
			p := requestTestPage("200", false, "")
			delete(p, "page_info")
			return p, nil
		},
	} {
		t.Run(name, func(t *testing.T) {
			rows, err := collectFriendRequests(context.Background(), first, next)
			if err == nil || rows != nil {
				t.Fatal("incomplete snapshot must not replace cache")
			}
		})
	}
	first["count"] = float64(3)
	if rows, err := collectFriendRequests(context.Background(), first, func(string) (map[string]any, error) { return requestTestPage("200", false, ""), nil }); err == nil || rows != nil {
		t.Fatal("total mismatch accepted")
	}
	empty := map[string]any{"edges": []any{}, "page_info": map[string]any{"has_next_page": false}}
	if rows, err := collectFriendRequests(context.Background(), empty, nil); err != nil || rows == nil || len(rows) != 0 {
		t.Fatal("explicit empty response must be a successful empty array")
	}
}

func TestFriendRequestResponseRejectsGraphQLErrorsAndTruncatedJSON(t *testing.T) {
	for _, raw := range []string{
		"{\"data\":{\"viewer\":{\"friending_possibilities\":{\"edges\":[]}}},\"errors\":[{\"code\":1}]}",
		"{\"data\":{\"viewer\":{\"friending_possibilities\":{\"edges\":[]}}}} truncated",
		"<html>login</html>",
	} {
		if rows, err := parseFriendRequestResponse([]byte(raw)); err == nil || rows != nil {
			t.Fatal("invalid response accepted")
		}
	}
}
