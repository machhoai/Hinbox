CREATE TABLE IF NOT EXISTS message_link_previews (
    message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    data TEXT NOT NULL
);
PRAGMA user_version=21;
