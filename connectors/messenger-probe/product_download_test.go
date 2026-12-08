package main

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

type mediaTestTransport func(*http.Request) (*http.Response, error)

func (f mediaTestTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return f(req)
}

func TestMediaURLFallbackAndExternalImageValidation(t *testing.T) {
	gate := newFaultDialer()
	gate.mediaOnce.Do(func() {
		gate.mediaClient = &http.Client{Transport: mediaTestTransport(func(req *http.Request) (*http.Response, error) {
			status, payload := http.StatusOK, "GIF89a test bytes"
			switch req.URL.Path {
			case "/expired":
				status, payload = http.StatusForbidden, ""
			case "/html":
				payload = "<html>invalid image</html>"
			}
			return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(payload)), ContentLength: int64(len(payload))}, nil
		})}
	})
	desc := openMediaDescriptor{URL: "https://a.fbcdn.net/expired", Fallbacks: []string{"https://media.tenor.com/ok"}, Sticker: true}
	if _, err := fetchMediaVariants(t.Context(), desc, gate); err != nil {
		t.Fatal(err)
	}
	if _, err := downloadMediaURL(t.Context(), "https://media.tenor.com/html", gate, 32, true); !errors.Is(err, errMediaFormat) {
		t.Fatalf("expected format error, got %v", err)
	}
	if _, err := downloadMediaURL(t.Context(), "https://media.tenor.com/ok", gate, 3, true); !errors.Is(err, errMediaTooLarge) {
		t.Fatalf("expected size error, got %v", err)
	}
	if _, err := downloadMediaURL(t.Context(), "https://media.tenor.com/ok", gate, 32, false); !errors.Is(err, errMediaSource) {
		t.Fatalf("expected external source refusal for regular media, got %v", err)
	}
}

func TestRefreshMediaOnlyAcceptsMatchingAttachmentAndThread(t *testing.T) {
	h := productHost{fetchWebHistory: func(_ context.Context, task socket.Task) (*table.LSTable, error) {
		fetch := task.(*socket.FetchMessagesTask)
		if fetch.ThreadKey != 42 || fetch.ReferenceMessageId != "next" {
			t.Fatal("wrong history request")
		}
		return &table.LSTable{LSInsertAttachment: []*table.LSInsertAttachment{
			{ThreadKey: 41, MessageId: "m", AttachmentFbid: "photo", PlayableUrl: "https://a.fbcdn.net/wrong"},
			{ThreadKey: 42, MessageId: "other", AttachmentFbid: "photo", PlayableUrl: "https://a.fbcdn.net/wrong"},
			{ThreadKey: 42, MessageId: "m", AttachmentFbid: "photo", PlayableUrl: "https://a.fbcdn.net/fresh", PreviewUrl: "https://a.fbcdn.net/small", AttachmentMimeType: "image/jpeg"},
		}}, nil
	}}
	cmd := productCommand{Thread: "42", TargetMessageID: "m", AttachmentKey: "media-preview:photo", MediaTime: 100, Before: 200, BeforeID: "next"}
	if desc, ok := h.refreshMediaURL(t.Context(), nil, cmd); !ok || !desc.Preview || desc.URL != "https://a.fbcdn.net/small" {
		t.Fatalf("wrong refreshed preview: %#v", desc)
	}
	cmd.AttachmentKey = "photo"
	if desc, ok := h.refreshMediaURL(t.Context(), nil, cmd); !ok || desc.URL != "https://a.fbcdn.net/fresh" {
		t.Fatalf("wrong refreshed original: %#v", desc)
	}
}
