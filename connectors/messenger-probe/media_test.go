package main

import "testing"

func TestMediaDownloadHostBoundary(t *testing.T) {
	for _, raw := range []string{"http://a.fbcdn.net/a", "https://127.0.0.1/a", "https://fbcdn.net.evil.test/a", "https://user:password@a.fbcdn.net/a", "https://a.fbcdn.net:444/a"} {
		if safeMediaURL(raw) {
			t.Fatalf("accepted forbidden address")
		}
	}
	if !safeMediaURL("https://a.fbcdn.net/a") {
		t.Fatal("rejected CDN")
	}
}
func TestMediaAttemptAndReceiptBoundaries(t *testing.T) {
	if !mediaOnce("test-alias", "image") || mediaOnce("test-alias", "image") {
		t.Fatal("duplicate attempt accepted")
	}
	if _, _, e := readFixture("../../private"); e == nil {
		t.Fatal("arbitrary path accepted")
	}
}
