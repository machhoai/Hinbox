package main

import (
	"context"
	"go.mau.fi/mautrix-meta/pkg/messagix/securehistory"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"testing"
	"time"
)

func TestWebMonthHistoryPaginatesToBoundary(t *testing.T) {
	calls := 0
	h := productHost{catalog: newCatalog(), writer: func(map[string]any) {}, fetchWebHistory: func(_ context.Context, task socket.Task) (*table.LSTable, error) {
		calls++
		if calls > 1 {
			fetch, ok := task.(*socket.FetchMessagesTask)
			if !ok || fetch.ReferenceTimestampMs != 800 || fetch.ReferenceMessageId != "first" {
				t.Fatal("cursor not carried to next page")
			}
		}
		timestamp, id := int64(800), "first"
		if calls == 2 {
			timestamp, id = 400, "boundary"
		}
		return &table.LSTable{LSInsertMessage: []*table.LSInsertMessage{{ThreadKey: 42, TimestampMs: timestamp, MessageId: id}}}, nil
	}}
	if !h.archive(&encryptedProbe{ctx: context.Background()}, productCommand{Thread: "42", Since: 500, Deadline: time.Now().Add(time.Minute)}) || calls != 2 {
		t.Fatal("did not load both month pages")
	}
}

func TestMonthHistoryCursor(t *testing.T) {
	yes, no := true, false
	for _, test := range []struct {
		name string
		next int64
		more *bool
		want bool
	}{
		{"older page", 800, &yes, true}, {"month reached", 500, &yes, false}, {"repeated", 1000, &yes, false}, {"forward", 1200, &yes, false}, {"empty cursor", 0, &yes, false}, {"exhausted", 800, &no, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			_, more := nextMonthPage(&securehistory.MessageRange{Range: &securehistory.MessageRangeInfo{Before: test.next, HasMoreBefore: test.more}}, 1000, 500)
			if more != test.want {
				t.Fatal("incorrect continuation")
			}
		})
	}
	if _, more := nextMonthPage(nil, 1000, 500); more {
		t.Fatal("nil page continued")
	}
}
func TestWebHistoryCursorIgnoresOtherThreads(t *testing.T) {
	page := &table.LSTable{LSInsertMessage: []*table.LSInsertMessage{
		{ThreadKey: 1, TimestampMs: 900, MessageId: "a"}, {ThreadKey: 2, TimestampMs: 100, MessageId: "wrong"}, {ThreadKey: 1, TimestampMs: 700, MessageId: "b"},
	}}
	timestamp, id := oldestWebMessage(page, 1)
	if timestamp != 700 || id != "b" {
		t.Fatal("wrong thread cursor")
	}
}
