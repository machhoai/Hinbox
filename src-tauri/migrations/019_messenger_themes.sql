CREATE TABLE messenger_themes (
    conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    value TEXT NOT NULL,
    checked_at INTEGER NOT NULL
);
PRAGMA user_version=19;
