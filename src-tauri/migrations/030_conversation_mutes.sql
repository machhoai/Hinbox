CREATE TABLE IF NOT EXISTS conversation_mutes (
    conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL CHECK(expires_at >= -1),
    sync_state TEXT NOT NULL CHECK(sync_state IN ('local','synced','queued','sending','unconfirmed')),
    request_id TEXT,
    sent_at INTEGER
);
PRAGMA user_version = 30;
