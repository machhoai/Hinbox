package main

import (
	"go.mau.fi/mautrix-meta/pkg/messagix/securehistory"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

// Use the server cursor even when a page contains messages that cannot decrypt.
// A repeated/forward cursor must stop rather than replaying indefinitely.
func nextMonthPage(page *securehistory.MessageRange, before, since int64) (int64, bool) {
	if since <= 0 || page == nil || page.Range == nil || page.ThreadMissing || page.Exception != nil || page.DeleteMailbox {
		return 0, false
	}
	info := page.Range
	if info.HasMoreBefore != nil && !*info.HasMoreBefore {
		return 0, false
	}
	next := info.Before
	return next, next > since && next > 0 && next < before
}

func oldestWebMessage(data *table.LSTable, thread int64) (int64, string) {
	if data == nil {
		return 0, ""
	}
	rows := append([]*table.LSInsertMessage{}, data.LSInsertMessage...)
	for _, row := range data.LSUpsertMessage {
		rows = append(rows, row.ToInsert())
	}
	var oldest int64
	var id string
	for _, row := range rows {
		if row.ThreadKey == thread && row.TimestampMs > 0 && row.MessageId != "" && (oldest == 0 || row.TimestampMs < oldest) {
			oldest, id = row.TimestampMs, row.MessageId
		}
	}
	return oldest, id
}
