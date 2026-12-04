CREATE TABLE IF NOT EXISTS conversation_read_marks (
    conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    manual_unread INTEGER NOT NULL DEFAULT 0,
    cleared_zalo_mark INTEGER
);
PRAGMA user_version = 29;
