package main

import (
	"context"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"testing"
)

func TestLookupDoesNotAuthorizeDifferentKindOrName(t *testing.T) {
	catalog := newCatalog()
	catalog.observe(&table.LSTable{LSDeleteThenInsertThread: []*table.LSDeleteThenInsertThread{
		{ThreadKey: 42, ThreadName: "Example", ThreadType: table.GROUP_THREAD},
	}})
	catalog.lookup([]byte(`{"op":"lookup","name":"Example","kind":"user"}`), nil)
	catalog.lookup([]byte(`{"op":"lookup","name":"Other","kind":"group"}`), nil)
	if len(catalog.selected) != 0 {
		t.Fatal("unmatched target was authorized")
	}
	catalog.lookup([]byte(`{"op":"lookup","name":"Example","kind":"group"}`), nil)
	if len(catalog.selected) != 1 {
		t.Fatal("exact match was not selectable")
	}
	// A guessed alias must be rejected without touching a network client.
	if !catalog.sendOpen(context.Background(), nil, []byte(`{"op":"send","alias":"o-invalid","text":"test"}`)) {
		t.Fatal("invalid alias not handled")
	}
}

func TestVietnameseTonePlacementNormalization(t *testing.T) {
	if foldName("Thùy Ngân") != foldName("Thuỳ Ngân") {
		t.Fatal("Vietnamese tone placement mismatch")
	}
	if foldName("Quốc Hoài") == foldName("Quốc Hải") {
		t.Fatal("distinct names collapsed")
	}
}

func TestHybridWebThreadMapsToDifferentEncryptedJID(t *testing.T) {
	c := newCatalog()
	c.observe(&table.LSTable{LSVerifyHybridThreadExists: []*table.LSVerifyHybridThreadExists{
		{ThreadKey: 111, ThreadJID: 222, ThreadType: table.ENCRYPTED_OVER_WA_ONE_TO_ONE},
	}})
	c.observe(&table.LSTable{LSUpdateOrInsertThread: []*table.LSUpdateOrInsertThread{
		{ThreadKey: 111, ThreadName: "Example", ThreadType: table.ENCRYPTED_OVER_WA_ONE_TO_ONE},
	}})
	if c.threads[111].JID != 222 {
		t.Fatal("web thread/JID mapping lost on metadata update")
	}
}
