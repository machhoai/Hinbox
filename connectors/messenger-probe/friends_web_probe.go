package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/go-querystring/query"
	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"go.mau.fi/mautrix-meta/pkg/messagix/types"
	"golang.org/x/net/html"
)

var friendQueryName = regexp.MustCompile(`\b(?:FriendingComet|CometFriends)[A-Za-z0-9_]*(?:PaginationQuery|DialogQuery|RefetchQuery)\b`)
var friendFieldName = regexp.MustCompile(`^[a-z_]+$`)
var friendScriptURL = regexp.MustCompile(`https://static\.xx\.fbcdn\.net/rsrc\.php/[A-Za-z0-9_./-]+\.js`)
var friendPersistedID = regexp.MustCompile(`\b(?:id|docID|doc_id)\s*:\s*["']?([0-9]{12,24})["']?`)
var friendDocumentLiteral = regexp.MustCompile(`["']([0-9]{12,24})["']`)
var friendArgument = regexp.MustCompile(`kind:"LocalArgument",name:"([A-Za-z0-9_]+)"`)
var friendOperationIDKind = regexp.MustCompile(`\bid\s*:\s*(null|[a-z])[,}]`)

var friendReadQueries = []string{
	"FriendingCometFriendsListPaginationQuery",
	"FriendingCometFriendRequestsGridPaginationQuery",
	"FriendingCometFriendRequestsSectionPanelPaginationQuery",
	"FriendingCometOutgoingRequestsDialogQuery",
	"FriendingCometOutgoingRequestsDialogPaginationQuery",
	"FriendingCometOutgoingRequestsPaginationQuery",
	"FriendingCometDeactivatedUserDialogQuery",
}

// Test whether the same connector session can reach the official list pages.
// The response body, redirect destination and credentials never enter output.
func probeFriendsWeb(ctx context.Context, client *messagix.Client, threads *table.LSTable) {
	transport := client.GetHTTP()
	catalog := newCatalog()
	catalog.observe(threads)
	for _, page := range []struct{ name, path string }{
		{"friends", "/friends/list/"},
		{"requests", "/friends/requests/"},
	} {
		request, cancel := context.WithTimeout(ctx, 15*time.Second)
		response, body, err := transport.MakeRequestOnceNoRedirect(
			request, "https://www.facebook.com"+page.path, http.MethodGet,
			transport.BuildHeaders(true, true), nil, types.NONE,
		)
		cancel()
		result := map[string]any{"event": "friends_web", "page": page.name, "state": "request_failed"}
		if response != nil {
			result["statusCode"] = response.StatusCode
		}
		if err == nil && response != nil && response.StatusCode == http.StatusOK {
			result["state"] = "returned"
			result["bytes"] = len(body)
			for field, marker := range map[string]string{
				"loginForm":         `name="pass"`,
				"friendingModules":  "FriendingComet",
				"requestListModule": "FriendRequests",
				"friendListModule":  "FriendsList",
				"relationshipField": `"friendship_status"`,
				"paginationField":   `"end_cursor"`,
			} {
				if bytes.Contains(body, []byte(marker)) {
					result[field] = 1
				}
			}
			connections := friendHTMLConnections(body)
			result["connections"] = len(connections)
			for category, connection := range connections {
				emitFriendShape(category, connection)
			}
			seen := make(map[string]struct{})
			for _, raw := range friendQueryName.FindAll(body, -1) {
				name := string(raw)
				if _, found := seen[name]; found {
					continue
				}
				seen[name] = struct{}{}
				emit(map[string]any{"event": "friend_query_name", "query": name})
			}
			documents := make(map[string]string)
			result["assets"] = discoverFriendDocuments(ctx, body, seen, documents, func(record map[string]any) { emit(record) })
			if page.name == "friends" {
				ids := probeFriendPages(ctx, transport, page.path, friendReadQueries[0], documents, connections["all_friends"], "all_friends", 20)
				probeFriendThreadMatches(catalog, ids)
				deactivated, _ := probeFriendPage(ctx, transport, page.path, friendReadQueries[6], documents[friendReadQueries[6]], "", 0, "")
				for category, connection := range deactivated {
					emitFriendShape(category, connection)
				}
			} else {
				probeFriendPages(ctx, transport, page.path, friendReadQueries[2], documents, connections["friending_possibilities"], "friending_possibilities", 15)
				outgoing, payload := probeFriendPage(ctx, transport, page.path, friendReadQueries[3], documents[friendReadQueries[3]], "", 0, "")
				if first := outgoing["outgoing_friend_requests_connection"]; first != nil {
					discoverFriendDocuments(ctx, payload, seen, documents, func(record map[string]any) { emit(record) })
					pagination := friendReadQueries[4]
					if documents[pagination] == "" {
						// The official dialog loaded this persisted query lazily.
						// The observed ID is only a fallback for the live probe.
						documents[pagination] = "9776114965832879"
					}
					probeFriendPages(ctx, transport, page.path, pagination, documents, first, "outgoing_friend_requests_connection", 10)
				}
			}
		}
		emit(result)
	}
}

func discoverFriendDocuments(ctx context.Context, body []byte, seenQueries map[string]struct{}, documents map[string]string, report func(map[string]any)) int {
	if report == nil {
		report = func(map[string]any) {}
	}
	// Public static assets use a separate client with no cookies or redirects.
	client := &http.Client{
		Timeout:       3 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse },
	}
	unique := make(map[string]struct{})
	assets := friendScriptURL.FindAll(bytes.ReplaceAll(body, []byte(`\/`), []byte("/")), -1)
	for _, raw := range assets {
		url := string(raw)
		if _, seen := unique[url]; seen {
			continue
		}
		if len(unique) == 32 {
			break
		}
		unique[url] = struct{}{}
		request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		if err != nil {
			continue
		}
		response, err := client.Do(request)
		if err != nil {
			continue
		}
		script, err := io.ReadAll(io.LimitReader(response.Body, 4*1024*1024))
		_ = response.Body.Close()
		if err != nil || response.StatusCode != http.StatusOK {
			continue
		}
		for _, rawName := range friendQueryName.FindAll(script, -1) {
			name := string(rawName)
			if _, found := seenQueries[name]; found {
				continue
			}
			seenQueries[name] = struct{}{}
			report(map[string]any{"event": "friend_query_name", "query": name})
		}
		for _, name := range friendReadQueries {
			for _, suffix := range []string{".graphql", "$Parameters", "_facebookRelayOperation"} {
				start := bytes.Index(script, []byte(`__d("`+name+suffix+`"`))
				if start < 0 {
					continue
				}
				module := script[start+4:]
				if end := bytes.Index(module, []byte(`__d("`)); end >= 0 {
					module = module[:end]
				}
				if id := friendPersistedID.FindSubmatch(module); id != nil {
					report(map[string]any{"event": "friend_query_definition", "query": name, "document": string(id[1])})
				} else if id := friendDocumentLiteral.FindSubmatch(module); id != nil {
					report(map[string]any{"event": "friend_query_literal", "query": name, "document": string(id[1])})
					if suffix == "_facebookRelayOperation" {
						documents[name] = string(id[1])
					}
				} else if id := friendOperationIDKind.FindSubmatch(module); id != nil {
					report(map[string]any{"event": "friend_query_id_expression", "query": name, "expression": string(id[1])})
				}
				for _, argument := range friendArgument.FindAllSubmatch(module, -1) {
					report(map[string]any{"event": "friend_query_argument", "query": name, "argument": string(argument[1])})
				}
			}
		}
	}
	return len(unique)
}

func friendHTMLConnections(body []byte) map[string]map[string]any {
	tokens := html.NewTokenizer(bytes.NewReader(body))
	matches := make(map[string]map[string]any)
	for {
		switch tokens.Next() {
		case html.ErrorToken:
			return matches
		case html.StartTagToken:
			token := tokens.Token()
			if token.Data != "script" {
				continue
			}
			for _, attr := range token.Attr {
				if attr.Key == "type" && attr.Val == "application/json" && tokens.Next() == html.TextToken {
					var value any
					if json.Unmarshal(tokens.Text(), &value) == nil {
						findFriendConnections(value, matches)
					}
					break
				}
			}
		}
	}
}

func findFriendConnections(value any, matches map[string]map[string]any) {
	switch node := value.(type) {
	case map[string]any:
		for key, entry := range node {
			if child, ok := entry.(map[string]any); ok &&
				(strings.Contains(key, "friend") || strings.Contains(key, "request")) &&
				friendFieldName.MatchString(key) && (child["edges"] != nil || child["nodes"] != nil) {
				matches[key] = child
			}
			findFriendConnections(entry, matches)
		}
	case []any:
		for _, entry := range node {
			findFriendConnections(entry, matches)
		}
	}
}

func probeFriendPage(ctx context.Context, transport *httpclient.HTTPClient, path, name, doc, cursor string, count int, connection string) (map[string]map[string]any, []byte) {
	if doc == "" {
		return nil, nil
	}
	variables := map[string]any{"scale": 1}
	if name == "FriendingCometDeactivatedUserDialogQuery" {
		// The official entrypoint supplies the current viewer's userID as id.
		variables["id"] = strconv.FormatInt(transport.GetCookies().GetUserID(), 10)
	}
	if count > 0 {
		if cursor == "" {
			return nil, nil
		}
		variables["cursor"], variables["count"] = cursor, count
	}
	form := transport.NewHTTPQuery()
	form.FbAPICallerClass = "RelayModern"
	form.FbAPIReqFriendlyName = name
	form.DocID = doc
	form.ServerTimestamps = "true"
	rawVariables, _ := json.Marshal(variables)
	form.Variables = string(rawVariables)
	fields, err := query.Values(form)
	if err != nil {
		return nil, nil
	}
	headers := transport.BuildHeaders(true, false)
	headers.Set("origin", "https://www.facebook.com")
	headers.Set("sec-fetch-dest", "empty")
	headers.Set("sec-fetch-mode", "cors")
	headers.Set("sec-fetch-site", "same-origin")
	headers.Set("referer", "https://www.facebook.com"+path)
	headers.Set("x-fb-friendly-name", name)
	headers.Set("x-fb-lsd", form.Lsd)
	request, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	response, body, err := transport.MakeRequestOnceNoRedirect(request, "https://www.facebook.com/api/graphql/", http.MethodPost, headers, []byte(fields.Encode()), types.FORM)
	result := map[string]any{"event": "friend_graphql_probe", "query": name, "state": "request_failed"}
	if response != nil {
		result["statusCode"] = response.StatusCode
	}
	matches := make(map[string]map[string]any)
	if err == nil {
		decoder := json.NewDecoder(bytes.NewReader(bytes.TrimPrefix(body, httpclient.AntiJSPrefix)))
		for {
			var payload struct {
				Data   any
				Errors []struct{ Code int }
			}
			if decoder.Decode(&payload) != nil {
				break
			}
			if len(payload.Errors) > 0 {
				result["errorCode"] = payload.Errors[0].Code
			}
			findFriendConnections(payload.Data, matches)
		}
		if (connection == "" && len(matches) > 0) || matches[connection] != nil {
			if _, failed := result["errorCode"]; !failed {
				result["state"] = "returned"
			}
		}
	}
	emit(result)
	if result["state"] != "returned" {
		return nil, nil
	}
	return matches, body
}

func probeFriendPages(ctx context.Context, transport *httpclient.HTTPClient, path, name string, documents map[string]string, first map[string]any, connection string, count int) map[int64]bool {
	ids := make(map[int64]bool)
	cursors := make(map[string]bool)
	page := first
	pages, duplicates, invalid := 0, 0, 0
	users, restricted, nullNodes, opaqueIDs := 0, 0, 0, 0
	terminal := 0
	state := "incomplete"
	for page != nil && pages < 25 {
		pages++
		rows, _ := page["edges"].([]any)
		if rows == nil {
			rows, _ = page["nodes"].([]any)
		}
		for _, entry := range rows {
			row, _ := entry.(map[string]any)
			if node, ok := row["node"].(map[string]any); ok {
				row = node
			}
			if row["node"] == nil && row["id"] == nil {
				nullNodes++
			}
			if row["__typename"] == "RestrictedUser" {
				restricted++
			}
			if row["__typename"] == "User" {
				users++
			}
			source, _ := row["id"].(string)
			id, err := strconv.ParseInt(source, 10, 64)
			if err != nil || id <= 0 {
				invalid++
				if source != "" {
					opaqueIDs++
				}
				continue
			}
			if ids[id] {
				duplicates++
			}
			ids[id] = true
		}
		info, _ := page["page_info"].(map[string]any)
		more, known := info["has_next_page"].(bool)
		if known && !more {
			terminal = 1
			if duplicates == 0 && invalid == 0 {
				state = "exhausted"
			}
			break
		}
		cursor, _ := info["end_cursor"].(string)
		if cursor == "" || cursors[cursor] || documents[name] == "" || pages == 25 {
			break
		}
		cursors[cursor] = true
		next, _ := probeFriendPage(ctx, transport, path, name, documents[name], cursor, count, connection)
		page = next[connection]
	}
	emit(map[string]any{"event": "friend_pagination", "page": connection, "state": state, "pages": pages, "rows": len(ids), "duplicates": duplicates, "invalidRows": invalid, "terminal": terminal, "users": users, "restricted": restricted, "nullNodes": nullNodes, "opaqueIds": opaqueIDs})
	return ids
}

func probeFriendThreadMatches(catalog *threadCatalog, ids map[int64]bool) {
	ordinary, encrypted := make(map[int64]bool), make(map[int64]bool)
	for _, thread := range catalog.threads {
		if !thread.Type.IsOneToOne() {
			continue
		}
		switch thread.Type {
		case table.ONE_TO_ONE:
			if ids[thread.ID] {
				ordinary[thread.ID] = true
			}
		case table.ENCRYPTED_OVER_WA_ONE_TO_ONE:
			if ids[thread.JID] {
				encrypted[thread.JID] = true
			}
		}
	}
	emit(map[string]any{"event": "friend_thread_matches", "ordinary": len(ordinary), "encrypted": len(encrypted)})
}

func emitFriendShape(category string, node map[string]any) {
	rows, ok := node["edges"].([]any)
	if !ok {
		rows, _ = node["nodes"].([]any)
	}
	result := map[string]any{"event": "friend_connection_shape", "state": category, "rows": len(rows)}
	if len(rows) > 0 {
		row, _ := rows[0].(map[string]any)
		if nested, ok := row["node"].(map[string]any); ok {
			row = nested
		}
		for _, field := range []string{"id", "name", "url", "profile_picture", "friendship_status", "target", "requester", "profile"} {
			if row[field] != nil {
				result[field] = 1
			}
		}
	}
	if page, ok := node["page_info"].(map[string]any); ok {
		if more, _ := page["has_next_page"].(bool); more {
			result["hasNext"] = 1
		}
		if cursor, _ := page["end_cursor"].(string); cursor != "" {
			result["hasCursor"] = 1
		}
	}
	if count, ok := node["count"].(float64); ok {
		result["total"] = count
	}
	emit(result)
}
