package main

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/google/uuid"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	waTypes "go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"testing"
	"time"
)

func TestProductReceivesDecryptedMessageOnCanonicalJID(t *testing.T) {
	h := productHost{ctx: context.Background(), catalog: newCatalog()}
	h.catalog.threads[42] = conversation{ID: 42, JID: 91, Name: "Synthetic user", Type: table.ONE_TO_ONE}
	called := false
	h.writer = func(frame map[string]any) {
		if frame["kind"] != "rich_messages" {
			t.Fatal("unexpected frame")
		}
		rows := frame["messages"].([]map[string]any)
		row := rows[0]["message"].(map[string]any)
		if row["threadId"] != waTypes.NewJID("91", waTypes.MessengerServer).String() || row["title"] != "Synthetic user" || row["historical"] != false {
			t.Fatal("wrong routing")
		}
		called = true
		if ack, ok := h.acks.LoadAndDelete(frame["id"]); ok {
			close(ack.(chan struct{}))
		}
	}
	h.encrypted(&events.FBMessage{Info: waTypes.MessageInfo{MessageSource: waTypes.MessageSource{Chat: waTypes.NewJID("91", waTypes.MessengerServer)}, ID: "synthetic", Timestamp: time.Unix(100, 0)}})
	if !called {
		t.Fatal("message disappeared")
	}
}

func TestProductRestoresOwnReadWatermarksFromWebThreadSnapshots(t *testing.T) {
	h := productHost{ctx: context.Background(), catalog: newCatalog()}
	var received []productReceipt
	h.writer = func(frame map[string]any) {
		if frame["kind"] != "receipts" {
			t.Fatalf("unexpected frame: %v", frame["kind"])
		}
		received = append(received, frame["receipts"].([]productReceipt)...)
		if ack, ok := h.acks.LoadAndDelete(frame["id"]); ok {
			close(ack.(chan struct{}))
		}
	}
	h.openReceipts(&table.LSTable{
		LSDeleteThenInsertThread: []*table.LSDeleteThenInsertThread{
			{ThreadKey: 17, ThreadType: table.ONE_TO_ONE, LastReadWatermarkTimestampMs: 100},
			{ThreadKey: 19, ThreadType: table.ENCRYPTED_OVER_WA_GROUP, LastReadWatermarkTimestampMs: 200},
		},
		LSUpdateOrInsertThread: []*table.LSUpdateOrInsertThread{
			{ThreadKey: 20, ThreadType: table.GROUP_THREAD, LastReadWatermarkTimestampMs: 300},
		},
	})
	if len(received) != 2 ||
		received[0] != (productReceipt{Thread: "17", Kind: "user", Through: 100, State: "read", SelfRead: true}) ||
		received[1] != (productReceipt{Thread: "20", Kind: "group", Through: 300, State: "read", SelfRead: true}) {
		t.Fatalf("unexpected receipts: %#v", received)
	}
}

func TestProductPublishesParticipantReadWatermarksAndSeparatesEncryptedSelfReads(t *testing.T) {
	h := productHost{ctx: context.Background(), catalog: newCatalog()}
	h.catalog.selfID = 42
	h.catalog.threads[17] = conversation{ID: 17, Type: table.ONE_TO_ONE}
	h.catalog.threads[20] = conversation{ID: 20, JID: 120, Type: table.ENCRYPTED_OVER_WA_GROUP}
	var received []productReceipt
	h.writer = func(frame map[string]any) {
		received = append(received, frame["receipts"].([]productReceipt)...)
		if ack, ok := h.acks.LoadAndDelete(frame["id"]); ok {
			close(ack.(chan struct{}))
		}
	}
	h.openReceipts(&table.LSTable{
		LSAddParticipantIdToGroupThread: []*table.LSAddParticipantIdToGroupThread{
			{ThreadKey: 17, ContactId: 17, ReadWatermarkTimestampMs: 100, ReadActionTimestampMs: 120},
			{ThreadKey: 20, ContactId: 51, ReadWatermarkTimestampMs: 200},
		},
	})
	peer := waTypes.NewJID("17", waTypes.MessengerServer)
	h.encryptedReceipt(&events.Receipt{
		MessageSource: waTypes.MessageSource{Chat: peer, Sender: waTypes.NewJID("42", waTypes.MessengerServer)},
		Type:          waTypes.ReceiptTypeRead, MessageIDs: []waTypes.MessageID{"incoming"},
	})
	h.encryptedReceipt(&events.Receipt{
		MessageSource: waTypes.MessageSource{Chat: peer, Sender: peer},
		Timestamp:     time.UnixMilli(250),
		Type:          waTypes.ReceiptTypeRead, MessageIDs: []waTypes.MessageID{"outgoing"},
	})
	if len(received) != 4 ||
		received[0] != (productReceipt{Thread: "17", Kind: "user", Through: 100, ReadAt: 120, State: "read", Actor: "17"}) ||
		received[1].Thread != waTypes.NewJID("120", waTypes.GroupServer).String() || received[1].Kind != "group" ||
		!received[2].SelfRead || received[3].SelfRead || received[3].Source != "outgoing" || received[3].ReadAt != 250 {
		t.Fatalf("unexpected receipts: %#v", received)
	}
}

func TestProductIDsAreStableProtocolUUIDs(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 100; i++ {
		id := productID()
		if _, err := uuid.Parse(id); err != nil || seen[id] {
			t.Fatal("invalid or duplicate request ID")
		}
		seen[id] = true
	}
}
func TestProductTitleUsesHybridMapping(t *testing.T) {
	c := newCatalog()
	c.selfID = 1
	c.contacts[91] = "Mapped user"
	h := productHost{catalog: c}
	thread := conversation{ID: 42, JID: 91, Type: table.ONE_TO_ONE}
	if h.title(thread) != "Mapped user" {
		t.Fatal("lost hybrid contact mapping")
	}
	thread.Name = "Named group"
	if h.title(thread) != "Named group" {
		t.Fatal("lost platform thread name")
	}
}
func TestProductCommandUsesSourceDestination(t *testing.T) {
	var cmd productCommand
	if json.Unmarshal([]byte(`{"version":2,"kind":"send_text","id":"request","threadId":"123@msgr","threadKind":"user","body":"Synthetic"}`), &cmd) != nil {
		t.Fatal("decode failed")
	}
	if cmd.Thread != "123@msgr" || cmd.Body != "Synthetic" || cmd.ThreadKind != "user" {
		t.Fatal("destination changed")
	}
}

func TestArchiveAlwaysEndsLoadingAndReportsWebFailure(t *testing.T) {
	for _, test := range []struct {
		name, thread, expected string
		failure                bool
	}{
		{"web failed", "42", "history_partial", true},
		{"web succeeded", "42", "history_ready", false},
		{"secure keys missing", "91@msgr", "history_partial", false},
		{"invalid target", "invalid", "history_partial", false},
	} {
		t.Run(test.name, func(t *testing.T) {
			var frames []map[string]any
			h := productHost{catalog: newCatalog(), writer: func(v map[string]any) { frames = append(frames, v) }, fetchWebHistory: func(context.Context, socket.Task) (*table.LSTable, error) {
				if test.failure {
					return nil, errors.New("synthetic fetch failure")
				}
				return &table.LSTable{}, nil
			}}
			h.archive(&encryptedProbe{ctx: context.Background()}, productCommand{Thread: test.thread})
			if len(frames) != 1 || frames[0]["code"] != test.expected {
				t.Fatalf("expected terminal %s, got %v", test.expected, frames)
			}
		})
	}
}

func TestReconnectSchedulesOneReadOnlyCatchupWithoutBlockingEvents(t *testing.T) {
	h := productHost{catchup: make(chan struct{}, 1), writer: func(map[string]any) {}}
	h.event(map[string]any{"event": "e2ee_connected"})
	h.event(map[string]any{"event": "e2ee_connected"})
	if len(h.catchup) != 1 {
		t.Fatal("reconnect should coalesce catch-up requests")
	}
	h.catchingUp.Store(true)
	writes := 0
	h.writer = func(map[string]any) { writes++ }
	if h.archive(&encryptedProbe{ctx: context.Background()}, productCommand{Thread: "invalid"}) {
		t.Fatal("invalid history succeeded")
	}
	if writes != 0 {
		t.Fatal("per-thread completion must not end the global loading barrier")
	}
}

func TestActivityTargetsRecentEncryptedHistoryByCanonicalJID(t *testing.T) {
	h := productHost{catalog: newCatalog()}
	h.catalog.threads[1] = conversation{Type: table.ENCRYPTED_OVER_WA_ONE_TO_ONE, JID: 101}
	h.catalog.threads[2] = conversation{Type: table.ENCRYPTED_OVER_WA_GROUP, JID: 202}
	h.catalog.threads[3] = conversation{Type: table.ONE_TO_ONE, JID: 303}
	h.catalog.threads[4] = conversation{Type: table.ENCRYPTED_OVER_WA_ONE_TO_ONE}
	h.catalog.threads[5] = conversation{Type: table.ENCRYPTED_OVER_WA_ONE_TO_ONE, JID: 505}
	h.catalog.threads[6] = h.catalog.threads[1]
	rows := &table.LSTable{
		LSRefreshLastActivityTimestamp: []*table.LSRefreshLastActivityTimestamp{{ThreadKey: 1}, {ThreadKey: 3}, {ThreadKey: 4}},
		LSUpdateThreadSnippetFromLastMessageV2: []*table.LSUpdateThreadSnippetFromLastMessageV2{
			{ThreadKey: 1}, {ThreadKey: 6},
		},
		LSUpdateOrInsertThread: []*table.LSUpdateOrInsertThread{
			{ThreadKey: 2, LastActivityTimestampMs: 110},
			{ThreadKey: 5, LastActivityTimestampMs: 90},
		},
	}
	targets := h.encryptedHistoryTargets(rows, 100)
	if len(targets) != 2 {
		t.Fatalf("got %d history requests, want one per affected encrypted conversation", len(targets))
	}
	got := map[waTypes.JID]bool{targets[0]: true, targets[1]: true}
	if !got[waTypes.NewJID("101", waTypes.MessengerServer)] || !got[waTypes.NewJID("202", waTypes.GroupServer)] {
		t.Fatal("history requests did not use the mapped personal and group JIDs")
	}
}
