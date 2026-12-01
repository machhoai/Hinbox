package main

import (
	"testing"

	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

func TestMailboxHistoryRequiresThreadRangeAndPreservesRecall(t *testing.T) {
	data := &table.LSTable{
		LSUpsertMessage: []*table.LSUpsertMessage{
			{ThreadKey: 10, TimestampMs: 55, MessageId: "r", IsUnsent: true},
		},
		LSInsertMessage: []*table.LSInsertMessage{
			{ThreadKey: 10, TimestampMs: 55, MessageId: "r", Text: "old payload"},
			{ThreadKey: 10, TimestampMs: 54, MessageId: "m", Text: "message"},
			{ThreadKey: 10, TimestampMs: 60, MessageId: "anchor", Text: "anchor"},
			{ThreadKey: 20, TimestampMs: 54, MessageId: "other", Text: "other thread"},
		},
		LSInsertBlobAttachment: []*table.LSInsertBlobAttachment{
			{ThreadKey: 10, MessageId: "m"},
			{ThreadKey: 10, MessageId: "r"},
			{ThreadKey: 20, MessageId: "m"},
		},
		LSInsertNewMessageRange: []*table.LSInsertNewMessageRange{
			{ThreadKey: 20},
			{ThreadKey: 10, MinTimestampMs: 54, MinMessageId: "m", HasMoreBefore: true},
		},
	}
	before := &mailboxHistoryCursor{ID: "anchor", Time: 60}
	page := mailboxHistoryFromTable(data, 10, before)
	if len(page.Messages) != 2 || page.Complete || page.Next == nil || page.Next.ID != "m" {
		t.Fatal("page must use the selected thread and a progressing cursor")
	}
	if page.Messages[0].ID != "m" || !page.Messages[0].HasMedia ||
		!page.Messages[1].Recalled || page.Messages[1].Text != "" || page.Messages[1].HasMedia {
		t.Fatal("media must stay with its thread and recalled content must be suppressed")
	}
	data.LSInsertNewMessageRange[1].MinTimestampMs = 60
	if page := mailboxHistoryFromTable(data, 10, before); page.Next != nil || page.Complete {
		t.Fatal("repeated cursor was treated as progress or end of history")
	}
	data.LSInsertNewMessageRange[1].HasMoreBefore = false
	if page := mailboxHistoryFromTable(data, 10, before); page.Next != nil || !page.Complete {
		t.Fatal("an explicit terminal range should end pagination")
	}
}
