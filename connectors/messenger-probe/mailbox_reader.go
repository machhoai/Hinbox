package main

import (
	"context"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	waTypes "go.mau.fi/whatsmeow/types"
)

type mailboxThread struct {
	ID        string           `json:"id"`
	SourceID  string           `json:"sourceId"`
	Kind      string           `json:"kind"`
	Name      string           `json:"name"`
	Preview   string           `json:"preview"`
	UpdatedAt int64            `json:"updatedAt"`
	Encrypted bool             `json:"encrypted"`
	Messages  []mailboxMessage `json:"messages"`
}

type mailboxMessage struct {
	Text string `json:"text"`
	Time int64  `json:"time"`
}

type mailboxSnapshot struct {
	Threads  []mailboxThread `json:"threads"`
	Complete bool            `json:"complete"`
}

func mailboxThreads(data *table.LSTable, folder mailboxFolder, catalog *threadCatalog, rows map[int64]mailboxThread, history map[int64]map[string]mailboxMessage) bool {
	catalog.observe(data)
	classified := true
	add := func(row table.ThreadInfo, updatedAt int64, preview string) {
		key := row.GetThreadKey()
		if key <= 0 {
			return
		}
		label := row.GetFolderName()
		scoped := folder != pendingFolder && row.GetParentThreadKey() == folder.parent
		if folder == archivedFolder && !scoped {
			return
		}
		if label != folder.name && !(scoped && ((folder == spamFolder && label == "other") ||
			(folder == archivedFolder && label == ""))) {
			if scoped {
				classified = false
			}
			return
		}
		kind := row.GetThreadType()
		switch kind {
		case table.ONE_TO_ONE, table.GROUP_THREAD, table.ENCRYPTED_OVER_WA_ONE_TO_ONE, table.ENCRYPTED_OVER_WA_GROUP:
		default:
			if folder != pendingFolder {
				classified = false
			}
			return
		}
		name := row.GetThreadName()
		if name == "" && kind.IsOneToOne() {
			name = catalog.contacts[key]
		}
		if name == "" {
			name = "Hội thoại Messenger"
		}
		if kind.IsWhatsApp() {
			preview = ""
		}
		previous, exists := rows[key]
		if !exists || updatedAt >= previous.UpdatedAt {
			kindName := "group"
			if kind.IsOneToOne() {
				kindName = "user"
			}
			rows[key] = mailboxThread{
				ID: strconv.FormatInt(key, 10), Kind: kindName, Name: boundedMailboxText(name, 240),
				Preview: boundedMailboxText(preview, 500), UpdatedAt: updatedAt, Encrypted: kind.IsWhatsApp(),
			}
		}
	}
	for _, row := range data.LSDeleteThenInsertThread {
		add(row, row.LastActivityTimestampMs, row.Snippet)
	}
	for _, row := range data.LSUpdateOrInsertThread {
		add(row, row.LastActivityTimestampMs, row.Snippet)
	}
	addMessage := func(message *table.LSInsertMessage) {
		thread, ok := rows[message.ThreadKey]
		if !ok || thread.Encrypted || message.MessageId == "" || message.IsUnsent || message.Text == "" || message.TimestampMs <= 0 {
			return
		}
		messages := history[message.ThreadKey]
		if messages == nil {
			messages = make(map[string]mailboxMessage)
			history[message.ThreadKey] = messages
		}
		if len(messages) < 5 {
			messages[message.MessageId] = mailboxMessage{boundedMailboxText(message.Text, 1000), message.TimestampMs}
		}
	}
	for _, message := range data.LSInsertMessage {
		addMessage(message)
	}
	for _, message := range data.LSUpsertMessage {
		addMessage(message.ToInsert())
	}
	return classified
}

func boundedMailboxText(value string, limit int) string {
	runes := []rune(strings.TrimSpace(value))
	if len(runes) > limit {
		runes = runes[:limit]
	}
	return string(runes)
}

func readMailbox(ctx context.Context, client *messagix.Client, bootstrap *table.LSTable, folder mailboxFolder, report func(map[string]any)) mailboxSnapshot {
	defer client.Disconnect()
	return readMailboxOnConnection(ctx, client, bootstrap, folder, report, mailboxUpdates(client))
}

func mailboxUpdates(client *messagix.Client) <-chan *table.LSTable {
	updates := make(chan *table.LSTable, 64)
	client.SetEventHandler(func(_ context.Context, event any) {
		if data, ok := event.(*table.LSTable); ok {
			select {
			case updates <- data:
			default:
			}
		}
	})
	return updates
}

func readMailboxOnConnection(connectionCtx context.Context, client *messagix.Client, bootstrap *table.LSTable, folder mailboxFolder, report func(map[string]any), updates <-chan *table.LSTable) mailboxSnapshot {
	result := mailboxSnapshot{Threads: []mailboxThread{}}
	ctx, cancel := context.WithTimeout(connectionCtx, 45*time.Second)
	defer cancel()
	if client.Connect(connectionCtx) != nil || client.WaitUntilCanSendMessages(ctx, 15*time.Second) != nil {
		return result
	}
	if folder != pendingFolder {
		// Facebook Web starts the ordinary request-list sync before the
		// dedicated folder query. Apply its initial transactions to seed cursors.
		initial, stop := context.WithTimeout(ctx, 8*time.Second)
		defer stop()
		groups := make(map[int64]bool)
		for len(groups) < 2 {
			select {
			case data := <-updates:
				client.PostHandlePublishResponse(data)
				for _, group := range []int64{1, 95} {
					if _, ok := mailboxRange(data, pendingFolder, group); ok {
						groups[group] = true
					}
				}
			case <-initial.Done():
				if report != nil {
					report(map[string]any{"state": "initial_sync_missing", "groups": len(groups)})
				}
				return result
			}
		}
	}
	catalog := newCatalog()
	catalog.observe(bootstrap)
	rows := make(map[int64]mailboxThread)
	history := make(map[int64]map[string]mailboxMessage)
	completeGroups := 0
	classified := true
	var firstPage *table.LSTable
	var deferredGroup95 *table.LSTable
	if folder != pendingFolder {
		request, stop := context.WithTimeout(ctx, 7*time.Second)
		firstPage, _ = client.ExecuteTasks(request,
			mailboxPageTask(client, folder, 1, math.MaxInt64, math.MaxInt64),
			mailboxPageTask(client, folder, 95, math.MaxInt64, math.MaxInt64),
		)
		stop()
		if firstPage == nil {
			return result
		}
	}
	for _, group := range []int64{1, 95} {
		var key int64
		timestamp := int64(9999999999999)
		if folder != pendingFolder {
			key, timestamp = math.MaxInt64, math.MaxInt64
		}
		seen := map[[2]int64]bool{{key, timestamp}: true}
	groupPages:
		for page := 1; page <= 12; page++ {
			request, stop := context.WithTimeout(ctx, 7*time.Second)
			var data *table.LSTable
			var err error
			if page == 1 && folder != pendingFolder {
				data = firstPage
				if group == 95 && deferredGroup95 != nil {
					data = deferredGroup95
				}
			} else {
				data, err = fetchMailboxPage(request, client, folder, group, key, timestamp)
			}
			if err != nil {
				if report != nil {
					report(map[string]any{"group": group, "page": page, "state": "request_failed"})
				}
				stop()
				break
			}
			for {
				if folder != pendingFolder && group == 1 {
					if _, ok := mailboxRange(data, folder, 95); ok {
						deferredGroup95 = data
					}
				}
				rangeRow, ok := mailboxRange(data, folder, group)
				if ok {
					next := [2]int64{rangeRow.MinThreadKey, rangeRow.MinLastActivityTimestampMS}
					advanced := next[0] > 0 && next[1] > 0 && next[1] <= timestamp && !seen[next]
					if !rangeRow.HasMoreBefore || advanced {
						if !mailboxThreads(data, folder, catalog, rows, history) {
							classified = false
						}
						if report != nil {
							report(map[string]any{"group": group, "page": page, "more": rangeRow.HasMoreBefore, "evidence": observeMailboxes(data), "scopedFolders": mailboxScopedLabels(data, folder)})
						}
						stop()
						if !rangeRow.HasMoreBefore {
							completeGroups++
							break groupPages
						}
						key, timestamp = next[0], next[1]
						seen[next] = true
						continue groupPages
					}
				}
				select {
				case data = <-updates:
				case <-request.Done():
					if report != nil {
						report(map[string]any{"group": group, "page": page, "state": "range_not_observed"})
					}
					stop()
					break groupPages
				}
			}
		}
	}
	for key, row := range rows {
		if row.Encrypted {
			if jid := catalog.threads[key].JID; jid > 0 {
				server := waTypes.MessengerServer
				if row.Kind == "group" {
					server = waTypes.GroupServer
				}
				row.SourceID = waTypes.NewJID(strconv.FormatInt(jid, 10), server).String()
			}
		} else {
			row.SourceID = row.ID
		}
		row.Messages = []mailboxMessage{}
		if !row.Encrypted {
			for _, message := range history[key] {
				row.Messages = append(row.Messages, message)
			}
			slices.SortFunc(row.Messages, func(a, b mailboxMessage) int {
				if a.Time < b.Time {
					return -1
				}
				if a.Time > b.Time {
					return 1
				}
				return strings.Compare(a.Text, b.Text)
			})
		}
		result.Threads = append(result.Threads, row)
	}
	slices.SortFunc(result.Threads, func(a, b mailboxThread) int {
		if a.UpdatedAt != b.UpdatedAt {
			if a.UpdatedAt > b.UpdatedAt {
				return -1
			}
			return 1
		}
		return strings.Compare(a.ID, b.ID)
	})
	result.Complete = completeGroups == 2 && classified
	return result
}
