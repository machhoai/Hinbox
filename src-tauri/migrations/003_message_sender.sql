ALTER TABLE messages ADD COLUMN sender_name TEXT NOT NULL DEFAULT '';
PRAGMA user_version=3;
