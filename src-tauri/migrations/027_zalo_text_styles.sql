CREATE TABLE IF NOT EXISTS draft_zalo_styles (
 conversation_id TEXT PRIMARY KEY REFERENCES drafts(conversation_id) ON DELETE CASCADE,
 data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox_zalo_styles (
 outbox_id TEXT PRIMARY KEY REFERENCES outbox(id) ON DELETE CASCADE,
 data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS message_zalo_styles (
 message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
 data TEXT NOT NULL
);
PRAGMA user_version=27;
