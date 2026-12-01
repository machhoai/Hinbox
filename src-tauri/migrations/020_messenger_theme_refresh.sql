ALTER TABLE messenger_themes ADD COLUMN generation INTEGER NOT NULL DEFAULT 1;
ALTER TABLE messenger_themes ADD COLUMN resolved_generation INTEGER NOT NULL DEFAULT 0;
PRAGMA user_version=20;
