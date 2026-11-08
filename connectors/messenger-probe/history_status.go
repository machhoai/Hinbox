package main

// Recovery outcomes are distinct from history paging. No PIN, upstream error
// text, or remaining-attempt count crosses this boundary.
func historyRestoreStatus(event map[string]any) string {
	if event["event"] == "history_restored" {
		switch event["status"] {
		case "passed", "already_restored":
			return "history_restore_ready"
		case "enrollment_unconfirmed":
			return "history_restore_unconfirmed"
		default:
			return "history_restore_failed"
		}
	}
	if event["event"] == "error" {
		switch event["code"] {
		case "pin_attempt_not_allowed", "backup_query_failed", "history_device_failed", "history_epochs_failed", "history_enrollment_prepare_failed":
			return "history_restore_failed"
		case "history_enrollment_unconfirmed":
			return "history_restore_unconfirmed"
		}
	}
	return ""
}
