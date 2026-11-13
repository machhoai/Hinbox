CREATE TABLE conversation_members (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 thread_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('user','group')),
 source_id TEXT NOT NULL,
 name TEXT NOT NULL,
 nickname TEXT,
 search_nickname TEXT,
 PRIMARY KEY(account_id,thread_id,kind,source_id)
) WITHOUT ROWID;
PRAGMA user_version=17;
