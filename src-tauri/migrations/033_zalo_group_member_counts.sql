CREATE TABLE IF NOT EXISTS zalo_group_member_counts (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 thread_id TEXT NOT NULL,
 total INTEGER NOT NULL CHECK(total BETWEEN 1 AND 2000),
 PRIMARY KEY(account_id, thread_id)
) WITHOUT ROWID;
PRAGMA user_version=33;
