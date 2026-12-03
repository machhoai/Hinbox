CREATE TABLE IF NOT EXISTS zalo_unread_marks (
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    thread_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('user','group')),
    marked_at INTEGER NOT NULL,
    PRIMARY KEY(account_id,thread_id,kind)
);
PRAGMA user_version=28;
