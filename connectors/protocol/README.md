# Connector protocol v1 (G1)

NDJSON over private stdin/stdout; UTF-8; maximum frame 8 MiB including newline. stderr is drained/discarded in G1; never mirror raw provider errors. No credential in process arguments, UI DTOs, or logs. Protocol fixtures are synthetic and offline.

Request: `{"version":1,"kind":"request","id":"uuid","method":"ping","params":{}}`

Response: `{"version":1,"kind":"response","id":"same-uuid","result":{"fixture":true,"connected":false}}`

Checkpoint: `{"version":1,"kind":"checkpoint","id":"request-uuid","revision":1,"payload":{"fixture":true}}`

Checkpoint acknowledgement: `{"version":1,"kind":"checkpoint_ack","id":"same-uuid","revision":1}`

Cancellation: `{"version":1,"kind":"cancel","id":"request-uuid"}`

The host rejects an unknown version, unknown frame fields, mismatched correlation ID, duplicate/stale checkpoint revision, oversized/truncated JSON, or unexpected EOF. One request is in flight per worker. A deadline covers write, read and checkpoint acknowledgement. On deadline or protocol failure, host sends bounded best-effort cancel then kills and reaps the worker. Dropping a worker kills its process. Graceful shutdown has a two-second deadline.

The host encrypts checkpoints with Windows CurrentUser DPAPI, flushes the encrypted temporary file, and replaces the previous encrypted checkpoint before acknowledging. No periodic snapshot success is assumed. This proves the storage/ACK boundary in G1, **not** that the G0 Go Messenger ratchet already uses it: provider adapters and per-account checkpoint/cursor integration are G2 work. A crash after a durable write but before ACK requires revision reconciliation on resume in G2; do not blindly replay stale checkpoints.

Three startup attempts use capped exponential backoff (250 ms to 30 s). Only idempotent `ping` is retried; checkpoint and future send mutations are not replayed. A one-shot G1 diagnostic does not run a permanent provider connection. Continuous heartbeat, capability/event frames, authentication, pagination, media, and production adapters must extend this versioned contract in G2 without allowing UI access to private checkpoint payloads.

The worker path is host-owned. The UI cannot pass executable paths, methods, URLs, filesystem paths or secrets to this supervisor. `worker.mjs` is a development/offline dependency on the installed Node runtime, not a bundled provider runtime.

## G2 application IPC additions

The public Tauri contract remains version 1 and never exposes private provider sessions. `get_conversation_page` accepts `before: null | {updatedAt, id}` and returns `{conversations, next}` in descending activity / ascending local ID order, 200 rows per page. The cursor stores the ordering tuple rather than looking up a row that may move during live activity. `get_snapshot` includes optional `conversationNext`; clients can walk pages and deduplicate by local ID while preserving selected conversations. Search/filter scope is explicitly the rows loaded on the client.

Message DTOs include `senderName` (optional for older clients/fixtures). SQLite migration 3 stores sender display names separately from group titles. Missing historical names are shown as unknown, not inferred from the group title.

Debug-only `test_connection_recovery` accepts optional `hold` and `resume` booleans. Default behavior remains an automatic 45-second isolated outage. A held test pauses supervisor retries until explicit resume; it never changes OS networking and never sends a message. Always resume a held test before ending a test session. Release builds reject this command.
