package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/google/go-querystring/query"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"go.mau.fi/mautrix-meta/pkg/messagix/types"
)

type productFriendRequest struct {
	SourceID    string `json:"sourceId"`
	DisplayName string `json:"displayName"`
	ProfileName string `json:"profileName"`
	Message     string `json:"message"`
	SourceTime  *int64 `json:"sourceTime"`
}

type friendRequestReader struct {
	mu        sync.Mutex
	documents map[string]string
	loadedAt  time.Time
}

var friendSourceID = regexp.MustCompile("^[1-9][0-9]{0,127}$")
var errFriendRequests = errors.New("friend_requests_unavailable")

func (reader *friendRequestReader) read(ctx context.Context, client *messagix.Client, direction string) ([]productFriendRequest, error) {
	reader.mu.Lock()
	defer reader.mu.Unlock()
	if direction != "incoming" && direction != "outgoing" {
		return nil, errFriendRequests
	}
	transport := client.GetHTTP()
	response, body, err := transport.MakeRequestOnceNoRedirect(ctx, "https://www.facebook.com/friends/requests/", http.MethodGet, transport.BuildHeaders(true, true), nil, types.NONE)
	if err != nil || response == nil || response.StatusCode != http.StatusOK {
		return nil, errors.New("friend_requests_initial_http")
	}
	connections := friendHTMLConnections(body)
	// A login page or unrelated response cannot clear the cached snapshot.
	if connections["friending_possibilities"] == nil {
		return nil, errors.New("friend_requests_initial_schema")
	}
	if reader.documents == nil || time.Since(reader.loadedAt) > 15*time.Minute {
		documents := make(map[string]string)
		discoverFriendDocuments(ctx, body, make(map[string]struct{}), documents, nil)
		reader.documents = documents
		reader.loadedAt = time.Now()
	}
	connection := "friending_possibilities"
	name := "FriendingCometFriendRequestsSectionPanelPaginationQuery"
	first := connections[connection]
	if direction == "outgoing" {
		connection = "outgoing_friend_requests_connection"
		connections, err = fetchFriendRequestPage(ctx, transport, "FriendingCometOutgoingRequestsDialogQuery", reader.documents["FriendingCometOutgoingRequestsDialogQuery"], map[string]any{"scale": 1})
		if err != nil {
			return nil, err
		}
		first = connections[connection]
		name = "FriendingCometOutgoingRequestsDialogPaginationQuery"
	}
	document := reader.documents[name]
	if direction == "outgoing" && document == "" {
		// Observed in the official lazy-loaded dialog. Response and completeness
		// validation still have to pass if the persisted query changes.
		document = "9776114965832879"
	}
	result, err := collectFriendRequests(ctx, first, func(cursor string) (map[string]any, error) {
		next, err := fetchFriendRequestPage(ctx, transport, name, document, map[string]any{"count": 20, "cursor": cursor, "scale": 1})
		return next[connection], err
	})
	if err != nil {
		reader.documents = nil
	}
	return result, err
}

func fetchFriendRequestPage(ctx context.Context, transport *httpclient.HTTPClient, name, document string, variables map[string]any) (map[string]map[string]any, error) {
	if document == "" {
		return nil, errors.New("friend_requests_query_missing")
	}
	form := transport.NewHTTPQuery()
	form.FbAPICallerClass, form.FbAPIReqFriendlyName = "RelayModern", name
	form.DocID, form.ServerTimestamps = document, "true"
	rawVariables, err := json.Marshal(variables)
	if err != nil {
		return nil, errFriendRequests
	}
	form.Variables = string(rawVariables)
	fields, err := query.Values(form)
	if err != nil {
		return nil, errFriendRequests
	}
	headers := transport.BuildHeaders(true, false)
	headers.Set("origin", "https://www.facebook.com")
	headers.Set("referer", "https://www.facebook.com/friends/requests/")
	headers.Set("sec-fetch-dest", "empty")
	headers.Set("sec-fetch-mode", "cors")
	headers.Set("sec-fetch-site", "same-origin")
	headers.Set("x-fb-friendly-name", name)
	headers.Set("x-fb-lsd", form.Lsd)
	response, body, err := transport.MakeRequestOnceNoRedirect(ctx, "https://www.facebook.com/api/graphql/", http.MethodPost, headers, []byte(fields.Encode()), types.FORM)
	if err != nil || response == nil || response.StatusCode != http.StatusOK || len(body) > 8*1024*1024 {
		return nil, errors.New("friend_requests_page_http")
	}
	return parseFriendRequestResponse(body)
}

func parseFriendRequestResponse(body []byte) (map[string]map[string]any, error) {
	matches := make(map[string]map[string]any)
	decoder := json.NewDecoder(bytes.NewReader(bytes.TrimPrefix(body, httpclient.AntiJSPrefix)))
	for {
		var payload struct {
			Data   any
			Errors []json.RawMessage
		}
		err := decoder.Decode(&payload)
		if err == io.EOF {
			break
		}
		if err != nil || len(payload.Errors) > 0 {
			return nil, errors.New("friend_requests_graphql_error")
		}
		findFriendConnections(payload.Data, matches)
	}
	if len(matches) == 0 {
		return nil, errors.New("friend_requests_page_schema")
	}
	return matches, nil
}

func collectFriendRequests(ctx context.Context, first map[string]any, next func(string) (map[string]any, error)) ([]productFriendRequest, error) {
	result := make([]productFriendRequest, 0)
	ids, cursors := make(map[string]bool), make(map[string]bool)
	page := first
	expected := -1
	if total, ok := first["count"].(float64); ok {
		if total < 0 || total > 5000 || total != float64(int(total)) {
			return nil, errFriendRequests
		}
		expected = int(total)
	}
	for count := 0; count < 250; count++ {
		if ctx.Err() != nil || page == nil {
			return nil, errFriendRequests
		}
		rows, ok := page["edges"].([]any)
		if !ok {
			rows, ok = page["nodes"].([]any)
		}
		if !ok || len(rows) > 200 {
			return nil, errFriendRequests
		}
		for _, entry := range rows {
			row, _ := entry.(map[string]any)
			if node, ok := row["node"].(map[string]any); ok {
				row = node
			}
			id, _ := row["id"].(string)
			name, _ := row["name"].(string)
			if !friendSourceID.MatchString(id) || ids[id] || strings.TrimSpace(name) == "" || len(name) > 4096 || len(result) >= 5000 {
				return nil, errors.New("friend_requests_invalid_profile")
			}
			ids[id] = true
			result = append(result, productFriendRequest{SourceID: id, DisplayName: name})
		}
		info, _ := page["page_info"].(map[string]any)
		more, known := info["has_next_page"].(bool)
		if !known {
			return nil, errFriendRequests
		}
		if !more {
			if expected >= 0 && len(result) != expected {
				return nil, errors.New("friend_requests_total_mismatch")
			}
			encoded, err := json.Marshal(result)
			if err != nil || len(encoded) > 4*1024*1024 {
				return nil, errFriendRequests
			}
			return result, nil
		}
		cursor, _ := info["end_cursor"].(string)
		if len(rows) == 0 || cursor == "" || len(cursor) > 16384 || cursors[cursor] {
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

var friendRequestUUID = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

func (h *productHost) friendRequests(ctx context.Context, client *messagix.Client, cmd productCommand) {
	if !friendRequestUUID.MatchString(cmd.AvatarRequest) || (cmd.Direction != "incoming" && cmd.Direction != "outgoing") {
		return
	}
	request, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	rows, err := h.friendRequestReader.read(request, client, cmd.Direction)
	if err != nil {
		rows = nil
	}
	if ctx.Err() == nil {
		h.commit("friend_requests_result", map[string]any{"requestId": cmd.AvatarRequest, "direction": cmd.Direction, "requests": rows})
	}
}
