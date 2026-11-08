CREATE TABLE contacts (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL,
 display_name TEXT NOT NULL,
 profile_name TEXT NOT NULL,
 search_name TEXT NOT NULL,
 present INTEGER NOT NULL DEFAULT 1 CHECK(present IN (0,1)),
 UNIQUE(account_id,source_id)
);
CREATE INDEX contact_names ON contacts(account_id,present,display_name,id);
CREATE TABLE contact_sync (
 account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 state TEXT NOT NULL,
 page INTEGER NOT NULL DEFAULT 0,
 updated_at INTEGER NOT NULL DEFAULT 0,
 last_success INTEGER,
 error_code TEXT
);
CREATE TABLE contact_staging (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL,
 display_name TEXT NOT NULL,
 profile_name TEXT NOT NULL,
 PRIMARY KEY(account_id,source_id)
);
PRAGMA user_version=12;
