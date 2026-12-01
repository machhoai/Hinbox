package main

import (
	"context"
	"fmt"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

type mailboxFolder struct {
	name   string
	parent int64
}

var pendingFolder = mailboxFolder{"pending", -1}
var spamFolder = mailboxFolder{"spam", -2}
var archivedFolder = mailboxFolder{"archived", -10}

func mailboxScopedLabels(data *table.LSTable, folder mailboxFolder) map[string]int {
	counts := make(map[string]int)
	add := func(row table.ThreadInfo) {
		if row.GetParentThreadKey() != folder.parent || row.GetThreadKey() <= 0 {
			return
		}
		switch name := row.GetFolderName(); name {
		case "other", "spam", "inbox", "pending", "archived", "":
			counts[name]++
		default:
			counts["unrecognized"]++
		}
	}
	for _, row := range data.LSDeleteThenInsertThread {
		add(row)
	}
	for _, row := range data.LSUpdateOrInsertThread {
		add(row)
	}
	return counts
}

// Read only ranges belonging to the requested sync group and parent.
func mailboxRange(data *table.LSTable, folder mailboxFolder, group int64) (*table.LSUpsertSyncGroupThreadsRange, bool) {
	if data == nil {
		return nil, false
	}
	var found *table.LSUpsertSyncGroupThreadsRange
	for _, row := range data.LSUpsertSyncGroupThreadsRange {
		if row.SyncGroup != group || row.ParentThreadKey != folder.parent || row.IsLoadingBefore {
			continue
		}
		if found != nil && (found.HasMoreBefore != row.HasMoreBefore ||
			found.MinThreadKey != row.MinThreadKey || found.MinLastActivityTimestampMS != row.MinLastActivityTimestampMS) {
			return nil, false
		}
		found = row
	}
	if found == nil {
		return nil, false
	}
	// Messenger labels the scoped Spam and Archived ranges differently from
	// the UI. Accept those labels only for their observed parent.
	named := false
	for _, row := range data.LSUpdateThreadsRangesV2 {
		if row.ParentThreadKey != folder.parent || row.MinThreadKey != found.MinThreadKey {
			continue
		}
		if row.FolderName != "" && row.FolderName != folder.name &&
			!(folder == spamFolder && row.FolderName == "other") &&
			!(folder == archivedFolder && row.FolderName == "inbox") {
			return nil, false
		}
		named = named || row.FolderName == folder.name ||
			(folder == archivedFolder && row.FolderName == "inbox")
	}
	if named || folder == spamFolder {
		return found, true
	}
	return nil, false
}

func fetchMailboxPage(ctx context.Context, client *messagix.Client, folder mailboxFolder, group int64, key, timestamp int64) (*table.LSTable, error) {
	data, err := client.ExecuteTasks(ctx, mailboxPageTask(client, folder, group, key, timestamp))
	if err != nil || data == nil {
		return nil, fmt.Errorf("mailbox_page_unavailable")
	}
	return data, nil
}

func mailboxPageTask(client *messagix.Client, folder mailboxFolder, group int64, key, timestamp int64) *socket.FetchThreadsTask {
	return &socket.FetchThreadsTask{
		ParentThreadKey: folder.parent, ReferenceThreadKey: key, ReferenceActivityTimestamp: timestamp,
		Cursor: client.GetCursor(group), SyncGroup: int(group),
	}
}

type mailboxEvidence struct {
	Ordinary          map[string]int `json:"ordinary"`
	EncryptedMappings map[string]int `json:"encryptedMappings"`
	NamedRanges       map[string]int `json:"namedRanges"`
	FolderRows        int            `json:"folderRows"`
	NamedPageSignals  map[string]int `json:"namedPageSignals"`
}

func sourceMailbox(name string) string {
	switch name {
	case "archived", "pending", "spam", "inbox":
		return name
	default:
		return ""
	}
}

// Summarize labels from a single observed table without treating a missing row
// as an empty folder or a hybrid mapping as proof of encrypted folder coverage.
func observeMailboxes(data *table.LSTable) mailboxEvidence {
	result := mailboxEvidence{
		Ordinary: map[string]int{}, EncryptedMappings: map[string]int{},
		NamedRanges: map[string]int{}, NamedPageSignals: map[string]int{},
	}
	if data == nil {
		return result
	}
	type observation struct {
		folder string
		hybrid bool
	}
	observations := make(map[int64]observation)
	conflicts := make(map[int64]bool)
	add := func(thread table.ThreadInfo) {
		key := thread.GetThreadKey()
		folder := sourceMailbox(thread.GetFolderName())
		kind := thread.GetThreadType()
		if key <= 0 || folder == "" {
			return
		}
		switch kind {
		case table.ONE_TO_ONE, table.GROUP_THREAD, table.ENCRYPTED_OVER_WA_ONE_TO_ONE, table.ENCRYPTED_OVER_WA_GROUP:
		default:
			return
		}
		next := observation{folder, kind.IsWhatsApp()}
		if previous, ok := observations[key]; ok && previous != next {
			conflicts[key] = true
		}
		observations[key] = next
	}
	for _, row := range data.LSDeleteThenInsertThread {
		add(row)
	}
	for _, row := range data.LSUpdateOrInsertThread {
		add(row)
	}
	for key, row := range observations {
		if conflicts[key] {
			continue
		}
		if row.hybrid {
			result.EncryptedMappings[row.folder]++
		} else {
			result.Ordinary[row.folder]++
		}
	}
	for _, row := range data.LSUpdateThreadsRangesV2 {
		if label := sourceMailbox(row.FolderName); label != "" {
			result.NamedRanges[label]++
		}
	}
	// Only correlate a sync range when its parent key has one unambiguous
	// explicit label in the same response.
	labels := make(map[int64]string)
	for _, row := range data.LSUpdateThreadsRangesV2 {
		if name := sourceMailbox(row.FolderName); name != "" && row.ParentThreadKey != 0 {
			if previous, exists := labels[row.ParentThreadKey]; exists && previous != name {
				labels[row.ParentThreadKey] = ""
			} else {
				labels[row.ParentThreadKey] = name
			}
		}
	}
	for _, row := range data.LSUpsertSyncGroupThreadsRange {
		label := labels[row.ParentThreadKey]
		if label == "" || row.IsLoadingBefore {
			continue
		}
		suffix := ".last"
		if row.HasMoreBefore {
			suffix = ".more"
		}
		result.NamedPageSignals[label+suffix]++
	}
	result.FolderRows = len(data.LSUpsertFolder)
	return result
}

func probeMailboxPages(ctx context.Context, client *messagix.Client, bootstrap *table.LSTable) {
	emit(map[string]any{"stage": "bootstrap", "evidence": observeMailboxes(bootstrap)})
	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	defer client.Disconnect()
	if client.Connect(ctx) != nil || client.WaitUntilCanSendMessages(ctx, 15*time.Second) != nil {
		emit(map[string]string{"stage": "pagination", "state": "connection_unavailable"})
		return
	}
	for _, group := range []int64{1, 95} {
		var previous *socket.KeyStoreData
		for page := 1; page <= 3; page++ {
			request, stop := context.WithTimeout(ctx, 8*time.Second)
			key, data, err := client.FetchMoreThreads(request, group)
			stop()
			result := map[string]any{"stage": "pagination", "syncGroup": group, "page": page}
			switch {
			case err != nil:
				result["state"] = "request_failed"
			case key == nil || data == nil:
				result["state"] = "no_further_fetch"
			default:
				result["state"] = "returned"
				result["evidence"] = observeMailboxes(data)
				result["rangeRows"] = len(data.LSUpsertSyncGroupThreadsRange)
				if previous != nil && *previous == *key {
					result["state"] = "no_range_progress"
				}
				snapshot := *key
				previous = &snapshot
			}
			emit(result)
			if result["state"] != "returned" {
				break
			}
		}
	}
}

// These are candidate web routes. Parsing a page only exposes its bootstrap
// records, so even a successful response cannot establish folder coverage.
func probeMailboxRoutes(ctx context.Context, client *messagix.Client) {
	for _, route := range []struct{ folder, suffix string }{
		{"archived", "/archived"},
		{"pending", "/requests"},
		{"spam", "/spam"},
		{"spam", "/requests/spam"},
	} {
		request, cancel := context.WithTimeout(ctx, 12*time.Second)
		parser := httpclient.NewModuleParser(client, client.GetHTTP(), httpclient.NewConfigs(client))
		err := parser.Load(request, client.GetEndpoint("messages")+route.suffix)
		cancel()
		result := map[string]any{"stage": "route", "folder": route.folder, "pathSuffix": route.suffix}
		if err != nil {
			result["state"] = "load_failed"
		} else {
			result["state"] = "parsed"
			result["evidence"] = observeMailboxes(parser.LS)
		}
		emit(result)
	}
}
