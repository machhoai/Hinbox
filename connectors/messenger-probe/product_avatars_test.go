package main

import (
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
	"testing"
)

func TestAvatarContactThreadAndJIDNamespaces(t *testing.T) {
	h := &productHost{catalog: newCatalog()}
	h.catalog.observe(&table.LSTable{
		LSDeleteThenInsertContact: []*table.LSDeleteThenInsertContact{{Id: 42, Name: "Same name", ProfilePictureUrl: "https://test.fbcdn.net/user.jpg"}},
		LSDeleteThenInsertThread:  []*table.LSDeleteThenInsertThread{{ThreadKey: 42, ThreadType: table.GROUP_THREAD, ThreadPictureUrl: "https://test.fbcdn.net/group.jpg"}},
	})
	if h.avatarURL("42", "user") != "https://test.fbcdn.net/user.jpg" {
		t.Fatal("user photo missing")
	}
	if h.avatarURL("42", "group") != "https://test.fbcdn.net/group.jpg" {
		t.Fatal("group used contact photo")
	}
	if h.avatarURL("42@msgr", "group") != "" {
		t.Fatal("JID must not collide with web thread key")
	}
	if h.avatarURL("43", "user") != "" {
		t.Fatal("must not resolve a photo by display name")
	}
	h.catalog.threads[41] = conversation{ID: 41, JID: 900, Type: table.ONE_TO_ONE, Avatar: "https://test.fbcdn.net/wrong-person.jpg"}
	if h.avatarURL("900@msgr", "group") != "" {
		t.Fatal("group JID must not match a personal thread with the same number")
	}
	h.catalog.observe(&table.LSTable{LSVerifyContactRowExists: []*table.LSVerifyContactRowExists{{ContactId: 42, ProfilePictureUrl: "https://test.fbcdn.net/updated.jpg"}}})
	if h.avatarURL("42", "user") != "https://test.fbcdn.net/updated.jpg" {
		t.Fatal("photo event did not refresh")
	}
}
