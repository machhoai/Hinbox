package main

import (
	"context"
	"encoding/json"
	"github.com/google/uuid"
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
		if frame["kind"] != "messages" {
			t.Fatal("unexpected frame")
		}
		rows := frame["messages"].([]map[string]any)
		if rows[0]["threadId"] != waTypes.NewJID("91", waTypes.MessengerServer).String() || rows[0]["title"] != "Synthetic user" || rows[0]["historical"] != false {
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
