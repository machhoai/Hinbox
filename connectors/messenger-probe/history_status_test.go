package main

import "testing"

func TestRestoreStatusDoesNotConfusePagingWithPINRecovery(t *testing.T) {
	cases := []struct {
		event    map[string]any
		expected string
	}{
		{map[string]any{"event": "history_restored", "status": "passed"}, "history_restore_ready"},
		{map[string]any{"event": "history_restored", "status": "pin_recovery_failed", "count": 3}, "history_restore_failed"},
		{map[string]any{"event": "history_restored", "status": "enrollment_unconfirmed"}, "history_restore_unconfirmed"},
		{map[string]any{"event": "error", "code": "backup_query_failed"}, "history_restore_failed"},
		{map[string]any{"event": "error", "code": "history_enrollment_unconfirmed"}, "history_restore_unconfirmed"},
		{map[string]any{"event": "error", "code": "history_not_ready"}, ""},
	}
	for _, c := range cases {
		if got := historyRestoreStatus(c.event); got != c.expected {
			t.Fatalf("wrong fixed recovery outcome: %s", got)
		}
	}
}
