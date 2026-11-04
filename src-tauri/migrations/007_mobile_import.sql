CREATE TABLE mobile_import_jobs (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 dataset TEXT NOT NULL, plan_hash TEXT NOT NULL,
 next_offset INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL,
 inserted INTEGER NOT NULL DEFAULT 0, duplicates INTEGER NOT NULL DEFAULT 0,
 excluded INTEGER NOT NULL DEFAULT 0, finished INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(account_id,dataset)
);
PRAGMA user_version=7;
