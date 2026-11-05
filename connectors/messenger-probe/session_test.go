package main

import (
	"context"
	"fmt"
	"go.mau.fi/mautrix-meta/pkg/messagix/httpclient"
	"testing"
)

func TestSessionRejectionExcludesNetworkAndRateLimits(t *testing.T) {
	for _, err := range []error{httpclient.ErrTokenInvalidated, fmt.Errorf("wrapped: %w", httpclient.ErrCheckpointRequired)} {
		if !sessionRejected(err) {
			t.Fatal("rejected credential must request login")
		}
	}
	for _, err := range []error{context.DeadlineExceeded, httpclient.ErrRateLimited, fmt.Errorf("connection refused")} {
		if sessionRejected(err) {
			t.Fatal("transient failure must preserve session")
		}
	}
}
