CREATE TABLE mobile_archive_threads (
 id TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 kind TEXT NOT NULL,source_thread TEXT NOT NULL,linked_conversation TEXT REFERENCES conversations(id),
 UNIQUE(account_id,kind,source_thread)
);
CREATE TABLE mobile_archive_messages (
 id TEXT PRIMARY KEY,thread_id TEXT NOT NULL REFERENCES mobile_archive_threads(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL,source_time INTEGER NOT NULL,self_sent INTEGER NOT NULL,sender_source TEXT NOT NULL,
 sender_name TEXT NOT NULL,body TEXT NOT NULL,content_type TEXT NOT NULL,reason TEXT NOT NULL,
 media_metadata TEXT NOT NULL DEFAULT '[]',media_key TEXT
);
CREATE INDEX mobile_archive_page ON mobile_archive_messages(thread_id,source_time,id);
CREATE TABLE mobile_archive_jobs(account_id TEXT NOT NULL REFERENCES accounts(id),dataset TEXT NOT NULL,plan_hash TEXT NOT NULL,next_offset INTEGER NOT NULL DEFAULT 0,inserted INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(account_id,dataset));
PRAGMA user_version=8;
