package main

import (
	"reflect"
	"testing"

	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

func TestMailboxProbeCountsExplicitLabelsPerTransport(t *testing.T) {
	data := &table.LSTable{
		LSDeleteThenInsertThread: []*table.LSDeleteThenInsertThread{
			{ThreadKey: 1, ThreadType: table.ONE_TO_ONE, FolderName: "pending"},
			{ThreadKey: 2, ThreadType: table.GROUP_THREAD, FolderName: "spam"},
			{ThreadKey: 3, ThreadType: table.ENCRYPTED_OVER_WA_GROUP, FolderName: "archived"},
			{ThreadKey: 4, ThreadType: table.ONE_TO_ONE, FolderName: "e2ee_cutover_archived"},
			{ThreadKey: 5, ThreadType: table.ONE_TO_ONE, FolderName: "archived"},
		},
		LSUpdateOrInsertThread: []*table.LSUpdateOrInsertThread{
			{ThreadKey: 1, ThreadType: table.ONE_TO_ONE, FolderName: "pending"},
			{ThreadKey: 5, ThreadType: table.ONE_TO_ONE, FolderName: "inbox"},
		},
		LSUpdateThreadsRangesV2: []*table.LSUpdateThreadsRangesV2{
			{FolderName: "pending", ParentThreadKey: 10},
			{FolderName: "archived", ParentThreadKey: 20},
			{FolderName: "spam", ParentThreadKey: 20},
		},
		LSUpsertSyncGroupThreadsRange: []*table.LSUpsertSyncGroupThreadsRange{
			{ParentThreadKey: 10, HasMoreBefore: true},
			{ParentThreadKey: 10, IsLoadingBefore: true},
			{ParentThreadKey: 20},
			{ParentThreadKey: 30},
		},
	}
	got := observeMailboxes(data)
	if !reflect.DeepEqual(got.Ordinary, map[string]int{"pending": 1, "spam": 1}) ||
		!reflect.DeepEqual(got.EncryptedMappings, map[string]int{"archived": 1}) ||
		!reflect.DeepEqual(got.NamedRanges, map[string]int{"pending": 1, "archived": 1, "spam": 1}) ||
		!reflect.DeepEqual(got.NamedPageSignals, map[string]int{"pending.more": 1}) {
		t.Fatalf("unexpected evidence: %+v", got)
	}
}

func TestPendingReadRequiresMatchingNamedRangeAndSkipsInboxRows(t *testing.T) {
	data := &table.LSTable{
		LSUpdateThreadsRangesV2: []*table.LSUpdateThreadsRangesV2{
			{FolderName: "pending", ParentThreadKey: -1, MinThreadKey: 17},
		},
		LSUpsertSyncGroupThreadsRange: []*table.LSUpsertSyncGroupThreadsRange{
			{SyncGroup: 1, ParentThreadKey: -1, MinThreadKey: 17, HasMoreBefore: true},
			{SyncGroup: 95, ParentThreadKey: -1, MinThreadKey: 18},
			{SyncGroup: 95, ParentThreadKey: -2, MinThreadKey: 17},
		},
		LSDeleteThenInsertThread: []*table.LSDeleteThenInsertThread{
			{ThreadKey: 17, FolderName: "pending", ThreadType: table.GROUP_THREAD},
			{ThreadKey: 18, FolderName: "inbox", ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 19, FolderName: "pending", ThreadType: table.ENCRYPTED_OVER_WA_ONE_TO_ONE, Snippet: "do not expose"},
		},
		LSInsertMessage: []*table.LSInsertMessage{
			{ThreadKey: 17, MessageId: "a", Text: "request", TimestampMs: 1},
			{ThreadKey: 17, MessageId: "b", Text: "recalled", TimestampMs: 2, IsUnsent: true},
			{ThreadKey: 18, MessageId: "c", Text: "inbox", TimestampMs: 3},
			{ThreadKey: 19, MessageId: "d", Text: "encrypted", TimestampMs: 4},
		},
	}
	if row, ok := mailboxRange(data, pendingFolder, 1); !ok || !row.HasMoreBefore {
		t.Fatal("missing pending range")
	}
	if _, ok := mailboxRange(data, pendingFolder, 95); ok {
		t.Fatal("accepted an unrelated terminal range")
	}
	rows := map[int64]mailboxThread{}
	history := map[int64]map[string]mailboxMessage{}
	mailboxThreads(data, pendingFolder, newCatalog(), rows, history)
	if len(rows) != 2 || !rows[19].Encrypted || rows[19].Preview != "" ||
		len(history) != 1 || len(history[17]) != 1 || history[17]["a"].Text != "request" {
		t.Fatal("pending selection included unrelated or unavailable content")
	}
}

func TestArchivedReadRequiresItsOwnParent(t *testing.T) {
	data := &table.LSTable{
		LSUpsertSyncGroupThreadsRange: []*table.LSUpsertSyncGroupThreadsRange{
			{SyncGroup: 1, ParentThreadKey: 0},
			{SyncGroup: 1, ParentThreadKey: -10, MinThreadKey: 25, HasMoreBefore: true},
		},
		LSUpdateThreadsRangesV2: []*table.LSUpdateThreadsRangesV2{
			{FolderName: "inbox", ParentThreadKey: 0},
			{FolderName: "inbox", ParentThreadKey: -10, MinThreadKey: 25},
		},
		LSDeleteThenInsertThread: []*table.LSDeleteThenInsertThread{
			{ThreadKey: 25, ParentThreadKey: -10, ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 26, ParentThreadKey: 0, ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 27, ParentThreadKey: 0, FolderName: "inbox", ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 28, ParentThreadKey: -10, FolderName: "e2ee_cutover_archived", ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 29, ParentThreadKey: 0, FolderName: "archived", ThreadType: table.ONE_TO_ONE},
		},
	}
	if page, ok := mailboxRange(data, archivedFolder, 1); !ok || !page.HasMoreBefore || page.MinThreadKey != 25 {
		t.Fatal("archive range was confused with the main inbox")
	}
	if _, ok := mailboxRange(data, archivedFolder, 95); ok {
		t.Fatal("a different sync group marked the archive complete")
	}
	rows := map[int64]mailboxThread{}
	complete := mailboxThreads(data, archivedFolder, newCatalog(), rows, map[int64]map[string]mailboxMessage{})
	if complete || len(rows) != 1 || rows[25].ID != "25" {
		t.Fatal("archive preview included unrelated or unclassified threads")
	}
}

func TestSpamReadUsesItsOwnRangeAndRows(t *testing.T) {
	data := &table.LSTable{
		LSUpsertSyncGroupThreadsRange: []*table.LSUpsertSyncGroupThreadsRange{
			{SyncGroup: 1, ParentThreadKey: -1, HasMoreBefore: true},
			{SyncGroup: 1, ParentThreadKey: -2, IsLoadingBefore: true},
			{SyncGroup: 95, ParentThreadKey: -2},
		},
		LSDeleteThenInsertThread: []*table.LSDeleteThenInsertThread{
			{ThreadKey: 1, FolderName: "pending", ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 2, FolderName: "spam", ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 3, FolderName: "inbox", ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 4, ParentThreadKey: -2, FolderName: "other", ThreadType: table.ONE_TO_ONE},
			{ThreadKey: 5, ParentThreadKey: -28, FolderName: "other", ThreadType: table.ONE_TO_ONE},
		},
	}
	if _, ok := mailboxRange(data, spamFolder, 1); ok {
		t.Fatal("loading range or a different parent marked Spam complete")
	}
	if row, ok := mailboxRange(data, spamFolder, 95); !ok || row.HasMoreBefore {
		t.Fatal("missing terminal range for Spam")
	}
	data.LSUpdateThreadsRangesV2 = []*table.LSUpdateThreadsRangesV2{{FolderName: "other", ParentThreadKey: -2}}
	if _, ok := mailboxRange(data, spamFolder, 95); !ok {
		t.Fatal("generic range label rejected for the observed Spam parent")
	}
	rows := map[int64]mailboxThread{}
	if !mailboxThreads(data, spamFolder, newCatalog(), rows, map[int64]map[string]mailboxMessage{}) {
		t.Fatal("observed Spam rows were not fully classified")
	}
	if rows[2].ID != "2" || rows[4].ID != "4" || len(rows) != 2 {
		t.Fatal("Spam list omitted scoped rows or included unrelated rows")
	}
	data.LSDeleteThenInsertThread = append(data.LSDeleteThenInsertThread,
		&table.LSDeleteThenInsertThread{ThreadKey: 6, ParentThreadKey: -2, FolderName: "unknown", ThreadType: table.ONE_TO_ONE})
	if mailboxThreads(data, spamFolder, newCatalog(), rows, map[int64]map[string]mailboxMessage{}) {
		t.Fatal("an unclassified row in the Spam parent was treated as fully classified")
	}
	if len(rows) != 2 {
		t.Fatal("Spam list included unrelated rows")
	}
	data.LSUpdateThreadsRangesV2 = []*table.LSUpdateThreadsRangesV2{{FolderName: "pending", ParentThreadKey: -2}}
	if _, ok := mailboxRange(data, spamFolder, 95); ok {
		t.Fatal("conflicting folder evidence marked Spam complete")
	}
}
