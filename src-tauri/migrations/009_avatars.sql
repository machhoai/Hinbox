CREATE TABLE avatar_cache (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('user','group')),
 file_id TEXT REFERENCES media_files(id) ON DELETE SET NULL,
 checked_at INTEGER NOT NULL DEFAULT 0,
 retry_after INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'pending',
 request_id TEXT,
 requested_at INTEGER NOT NULL DEFAULT 0,
 UNIQUE(account_id,kind,source_id)
);
CREATE INDEX avatar_queue ON avatar_cache(account_id,state,requested_at);
PRAGMA user_version=9;
