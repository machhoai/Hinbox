package main

import (
	"context"
	"errors"
	"net"
	"strconv"
	"time"

	"go.mau.fi/mautrix-meta/pkg/messagix"
	"go.mau.fi/mautrix-meta/pkg/messagix/socket"
	"go.mau.fi/mautrix-meta/pkg/messagix/table"
)

type openMediaDescriptor struct {
	Type      string   `json:"type"`
	URL       string   `json:"url"`
	Fallbacks []string `json:"fallbacks,omitempty"`
	Sticker   bool     `json:"sticker,omitempty"`
	Preview   bool     `json:"preview,omitempty"`
}

func mediaURLs(kind string, urls ...string) []string {
	var out []string
	seen := map[string]bool{}
	for _, raw := range urls {
		if len(raw) <= 4096 && !seen[raw] && (safeMediaURL(raw) || kind == "sticker" && externalStickerURL(raw)) {
			seen[raw] = true
			out = append(out, raw)
		}
	}
	return out
}

func fetchMediaVariants(ctx context.Context, desc openMediaDescriptor, gate *faultDialer) ([]byte, error) {
	err := errMediaSource
	limit := int64(maxMediaBytes)
	timeout := 45 * time.Second
	if desc.Preview {
		limit = 2 * 1024 * 1024
	}
	if desc.Sticker {
		limit = 8 * 1024 * 1024
	}
	if desc.Preview || desc.Sticker {
		timeout = 14 * time.Second
	}
	ctx, stop := context.WithTimeout(ctx, timeout)
	defer stop()
	seen := map[string]bool{}
	for _, raw := range append([]string{desc.URL}, desc.Fallbacks...) {
		if raw == "" || seen[raw] {
			continue
		}
		seen[raw] = true
		data, failure := downloadMediaURL(ctx, raw, gate, limit, desc.Sticker)
		if failure == nil && len(data) > 0 {
			return data, nil
		}
		if failure == nil {
			failure = errMediaFormat
		}
		if errors.Is(failure, errMediaExpired) || !errors.Is(err, errMediaExpired) {
			err = failure
		}
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
	}
	return nil, err
}

// The history request is bounded and only a matching attachment from the
// same message and thread may replace the expired URL.
func (h *productHost) refreshMediaURL(ctx context.Context, client *messagix.Client, cmd productCommand) (openMediaDescriptor, bool) {
	thread, err := strconv.ParseInt(cmd.Thread, 10, 64)
	if err != nil || thread <= 0 || cmd.TargetMessageID == "" || cmd.AttachmentKey == "" || cmd.MediaTime <= 0 {
		return openMediaDescriptor{}, false
	}
	task := &socket.FetchMessagesTask{ThreadKey: thread, Direction: 0, ReferenceTimestampMs: cmd.MediaTime + 1, ReferenceMessageId: cmd.TargetMessageID, SyncGroup: 1}
	if cmd.BeforeID != "" && cmd.Before > cmd.MediaTime {
		task.ReferenceTimestampMs, task.ReferenceMessageId = cmd.Before, cmd.BeforeID
	}
	if client != nil {
		task.Cursor = client.GetCursor(1)
	}
	fetch := h.fetchWebHistory
	if fetch == nil {
		if client == nil {
			return openMediaDescriptor{}, false
		}
		fetch = func(ctx context.Context, task socket.Task) (*table.LSTable, error) {
			return client.ExecuteTasks(ctx, task)
		}
	}
	result, err := fetch(ctx, task)
	if err != nil || result == nil {
		return openMediaDescriptor{}, false
	}
	for _, a := range openAttachments(result, cmd.TargetMessageID, thread) {
		if a.SourceKey == cmd.AttachmentKey {
			desc, ok := a.Descriptor.(openMediaDescriptor)
			return desc, ok && desc.URL != ""
		}
	}
	return openMediaDescriptor{}, false
}

func mediaDownloadError(err error) string {
	var networkErr net.Error
	switch {
	case errors.Is(err, errMediaExpired):
		return "media_expired"
	case errors.Is(err, errMediaTooLarge):
		return "too_large"
	case errors.Is(err, errMediaSource):
		return "media_source_blocked"
	case errors.Is(err, errMediaFormat):
		return "invalid_media"
	case errors.Is(err, context.DeadlineExceeded) || errors.As(err, &networkErr) && networkErr.Timeout():
		return "media_timeout"
	default:
		return "download_failed"
	}
}
