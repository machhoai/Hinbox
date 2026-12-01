package main

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

type mailboxHistoryCursor struct {
	ID   string `json:"id"`
	Time int64  `json:"time"`
}

type mailboxHistoryMessage struct {
	ID       string `json:"id"`
	Text     string `json:"text"`
	Time     int64  `json:"time"`
	Recalled bool   `json:"recalled"`
	HasMedia bool   `json:"hasMedia"`
}

type mailboxHistoryPage struct {
	Messages []mailboxHistoryMessage `json:"messages"`
	Next     *mailboxHistoryCursor   `json:"next"`
	Complete bool                    `json:"complete"`
}

func mailboxHistoryFromTable(data *table.LSTable, thread int64, before *mailboxHistoryCursor) *mailboxHistoryPage {
	if data == nil {
		return nil
	}
	page := &mailboxHistoryPage{Messages: []mailboxHistoryMessage{}}
	rows := make(map[string]mailboxHistoryMessage)
	for _, message := range data.LSUpsertMessage {
		if message.ThreadKey == thread {
			addMailboxHistoryMessage(rows, message.ToInsert(), before)
		}
	}
	for _, message := range data.LSInsertMessage {
		if message.ThreadKey == thread {
			addMailboxHistoryMessage(rows, message, before)
		}
	}
	for _, attachment := range data.LSInsertAttachment {
		if attachment.ThreadKey == thread {
			row, ok := rows[attachment.MessageId]
			if ok && !row.Recalled {
				row.HasMedia = true
				rows[row.ID] = row
			}
		}
	}
	for _, attachment := range data.LSInsertBlobAttachment {
		if attachment.ThreadKey == thread {
			row, ok := rows[attachment.MessageId]
			if ok && !row.Recalled {
				row.HasMedia = true
				rows[row.ID] = row
			}
		}
	}
	for _, row := range rows {
		page.Messages = append(page.Messages, row)
	}
	slices.SortFunc(page.Messages, func(a, b mailboxHistoryMessage) int {
		if a.Time < b.Time {
			return -1
		}
		if a.Time > b.Time {
			return 1
		}
		return strings.Compare(a.ID, b.ID)
	})
	var rangeRow *table.LSInsertNewMessageRange
	for _, candidate := range data.LSInsertNewMessageRange {
		if candidate.ThreadKey != thread {
			continue
		}
		if rangeRow != nil && (candidate.MinTimestampMs != rangeRow.MinTimestampMs ||
			candidate.MinMessageId != rangeRow.MinMessageId || candidate.HasMoreBefore != rangeRow.HasMoreBefore) {
			return page
		}
		rangeRow = candidate
	}
	if rangeRow == nil {
		return page
	}
	if !rangeRow.HasMoreBefore {
		page.Complete = true
	} else if rangeRow.MinTimestampMs > 0 && rangeRow.MinMessageId != "" &&
		(before == nil || rangeRow.MinTimestampMs < before.Time) {
		page.Next = &mailboxHistoryCursor{rangeRow.MinMessageId, rangeRow.MinTimestampMs}
	}
	return page
}

func addMailboxHistoryMessage(rows map[string]mailboxHistoryMessage, message *table.LSInsertMessage, before *mailboxHistoryCursor) {
	if message.TimestampMs <= 0 || message.MessageId == "" || len(message.MessageId) > 512 ||
		(before != nil && (message.TimestampMs > before.Time || message.MessageId == before.ID)) {
		return
	}
	if prior := rows[message.MessageId]; prior.Recalled || message.IsUnsent {
		rows[message.MessageId] = mailboxHistoryMessage{ID: message.MessageId, Time: message.TimestampMs, Recalled: true}
		return
	}
	rows[message.MessageId] = mailboxHistoryMessage{ID: message.MessageId, Text: boundedMailboxText(message.Text, 8000), Time: message.TimestampMs, HasMedia: message.StickerId != 0}
}

func fetchMailboxHistory(ctx context.Context, client *messagix.Client, threadID string, before *mailboxHistoryCursor, updates <-chan *table.LSTable) *mailboxHistoryPage {
	key, err := strconv.ParseInt(threadID, 10, 64)
	if err != nil || key <= 0 {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	// The same socket returned the folder pages. Discard queued transactions
	// from those reads before requesting a conversation history page.
	for n := len(updates); n > 0; n-- {
		<-updates
	}
	var task socket.Task = &socket.CreateThreadTask{ThreadFBID: key, SyncGroup: 1}
	if before != nil {
		task = &socket.FetchMessagesTask{ThreadKey: key, Direction: 0, ReferenceTimestampMs: before.Time, ReferenceMessageId: before.ID, SyncGroup: 1, Cursor: client.GetCursor(1)}
	}
	data, err := client.ExecuteTasks(ctx, task)
	if err != nil {
		return nil
	}
	var partial *mailboxHistoryPage
	for {
		page := mailboxHistoryFromTable(data, key, before)
		if page != nil {
			if page.Complete || page.Next != nil {
				return page
			}
			if len(page.Messages) > 0 {
				partial = page
			}
		}
		select {
		case data = <-updates:
		case <-ctx.Done():
			return partial
		}
	}
}
