CREATE TABLE zalo_aliases (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL,
 alias TEXT NOT NULL,
 search_alias TEXT NOT NULL,
 PRIMARY KEY(account_id,source_id)
) WITHOUT ROWID;
PRAGMA user_version=16;
