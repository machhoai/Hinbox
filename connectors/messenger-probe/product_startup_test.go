package main

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

func TestBootstrapPublishesRoutingAndWaitsForDurableBatches(t *testing.T) {
	frames := make(chan map[string]any, 8)
	h := &productHost{ctx: context.Background(), catalog: newCatalog(), writer: func(frame map[string]any) { frames <- frame }}
	data := &table.LSTable{LSDeleteThenInsertThread: []*table.LSDeleteThenInsertThread{
		{ThreadKey: 42, ThreadName: "Synthetic", ThreadType: table.ONE_TO_ONE},
	}}
	for i := 0; i < 41; i++ {
		data.LSInsertMessage = append(data.LSInsertMessage, &table.LSInsertMessage{
			ThreadKey: 42, MessageId: fmt.Sprint(i), TimestampMs: int64(i + 1), Text: "Synthetic",
		})
	}
	done := h.startBootstrap(data)
	h.catalog.mutex.Lock()
	thread := h.catalog.threads[42]
	h.catalog.mutex.Unlock()
	if thread.Name != "Synthetic" {
		t.Fatal("routing metadata must be available before ingest finishes")
	}
	total, batches := 0, 0
	for {
		select {
		case frame := <-frames:
			if frame["kind"] == "rich_messages" {
				rows := frame["messages"].([]map[string]any)
				if len(rows) > 20 {
					t.Fatal("unbounded message batch")
				}
				for _, row := range rows {
					base := row["message"].(map[string]any)
					if base["sourceId"] != fmt.Sprint(total) || base["historical"] != true {
						t.Fatal("bootstrap order or historical flag changed")
					}
					total++
				}
				batches++
			}
			if frame["id"] != nil {
				select {
				case <-done:
					t.Fatal("bootstrap finished before the host acknowledged its data")
				default:
				}
				if ack, ok := h.acks.LoadAndDelete(frame["id"]); ok {
					close(ack.(chan struct{}))
				}
			}
		case <-done:
			if total != 41 || batches != 3 {
				t.Fatalf("expected all 41 messages in 3 batches, got %d in %d", total, batches)
			}
			return
		case <-time.After(2 * time.Second):
			t.Fatal("bootstrap did not finish")
		}
	}
}

func TestInventoryOnlyPublishesChangedConversationMetadata(t *testing.T) {
	var rows []productConversation
	h := &productHost{ctx: context.Background(), catalog: newCatalog()}
	h.writer = func(frame map[string]any) {
		rows = append(rows, frame["conversations"].([]productConversation)...)
		if ack, ok := h.acks.LoadAndDelete(frame["id"]); ok {
			close(ack.(chan struct{}))
		}
	}
	h.catalog.threads[42] = conversation{ID: 42, Name: "Synthetic", Type: table.ONE_TO_ONE}
	h.inventory()
	h.inventory()
	if len(rows) != 1 {
		t.Fatal("unchanged inventory was replayed")
	}
	thread := h.catalog.threads[42]
	thread.Name = "Renamed"
	h.catalog.threads[42] = thread
	h.inventory()
	if len(rows) != 2 || rows[1].Title != "Renamed" {
		t.Fatal("metadata change was lost")
	}
}

func TestBackgroundPagesYieldToForegroundAndCancel(t *testing.T) {
	h := &productHost{}
	h.archiveMutex.Lock()
	foreground := make(chan struct{})
	go func() {
		h.archiveMutex.Lock()
		close(foreground)
		h.archiveMutex.Unlock()
	}()
	if !h.yieldArchive(context.Background()) {
		t.Fatal("background wait failed")
	}
	select {
	case <-foreground:
	default:
		t.Fatal("foreground did not acquire the archive lane")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if h.yieldArchive(ctx) {
		t.Fatal("cancellation was ignored")
	}
	h.archiveMutex.Unlock()
}

func TestBackgroundResumeKeepsOverlapAndRejectsFutureProgress(t *testing.T) {
	h := &productHost{historyProgress: map[string]int64{"completed": 400000, "future": 900000}}
	for _, test := range []struct {
		thread string
		want   int64
	}{
		{"completed", 340000}, {"future", 100000}, {"legacy", 100000},
	} {
		if got := h.backgroundSince(test.thread, 100000, 500000); got != test.want {
			t.Fatalf("incorrect resume boundary for %s: %d", test.thread, got)
		}
	}
}

func TestBackgroundProgressSurvivesSessionCheckpoint(t *testing.T) {
	var payload []byte
	h := &productHost{ctx: context.Background(), historyProgress: map[string]int64{"42": 400000}}
	h.writer = func(frame map[string]any) {
		var err error
		payload, err = json.Marshal(frame["payload"])
		if err != nil {
			t.Fatal(err)
		}
		if ack, ok := h.acks.LoadAndDelete(frame["id"]); ok {
			close(ack.(chan struct{}))
		}
	}
	h.event(map[string]any{"event": "private_checkpoint", "cookies": map[string]string{}, "deviceStore": []byte{}, "historyDevice": nil})
	var session struct {
		HistoryProgress map[string]int64 `json:"historyProgress"`
	}
	if err := json.Unmarshal(payload, &session); err != nil {
		t.Fatal(err)
	}
	restarted := &productHost{historyProgress: session.HistoryProgress}
	if restarted.backgroundSince("42", 100000, 500000) != 340000 {
		t.Fatal("restart lost the completed history boundary")
	}
}
