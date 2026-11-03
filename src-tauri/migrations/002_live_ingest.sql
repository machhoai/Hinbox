CREATE TABLE live_ingest_receipts (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 batch_id TEXT NOT NULL,
 committed_at INTEGER NOT NULL,
 PRIMARY KEY(account_id,batch_id)
);
PRAGMA user_version=2;
