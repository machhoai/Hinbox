CREATE TABLE accounts (
 id TEXT PRIMARY KEY, platform TEXT NOT NULL CHECK(platform IN ('messenger','zalo')),
 source_id TEXT NOT NULL, display_name TEXT NOT NULL, fixture INTEGER NOT NULL DEFAULT 0,
 UNIQUE(platform, source_id)
);
CREATE TABLE session_references (account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, vault_key TEXT NOT NULL UNIQUE);
CREATE TABLE conversations (
 id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('user','group')),
 title TEXT NOT NULL, preview TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL DEFAULT 0,
 unread INTEGER NOT NULL DEFAULT 0 CHECK(unread>=0), fixture INTEGER NOT NULL DEFAULT 0,
 UNIQUE(account_id,source_id,kind)
);
CREATE TABLE participants (conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, source_id TEXT NOT NULL, name TEXT NOT NULL, role TEXT, PRIMARY KEY(conversation_id,source_id));
CREATE TABLE messages (
 id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', content_type TEXT NOT NULL,
 source_time INTEGER NOT NULL, received_time INTEGER NOT NULL, updated_time INTEGER NOT NULL,
 self_sent INTEGER NOT NULL DEFAULT 0, fixture INTEGER NOT NULL DEFAULT 0, extension_version INTEGER NOT NULL DEFAULT 1,
 extension_json TEXT NOT NULL DEFAULT '{}', UNIQUE(conversation_id,source_id)
);
CREATE INDEX messages_timeline ON messages(conversation_id, source_time, id);
CREATE INDEX conversations_order ON conversations(updated_at DESC,id);
CREATE TABLE attachments (id TEXT PRIMARY KEY,message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,kind TEXT NOT NULL,mime TEXT, size INTEGER,cache_key TEXT, state TEXT NOT NULL DEFAULT 'pending');
CREATE TABLE reactions(message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,actor_id TEXT NOT NULL,reaction TEXT NOT NULL,PRIMARY KEY(message_id,actor_id));
CREATE TABLE receipts(message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,actor_id TEXT NOT NULL,state TEXT NOT NULL,time INTEGER NOT NULL,PRIMARY KEY(message_id,actor_id));
CREATE TABLE drafts(conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,body TEXT NOT NULL,updated_at INTEGER NOT NULL);
CREATE TABLE outbox(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,client_id TEXT NOT NULL UNIQUE,body TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('queued','sending','accepted','failed','unknown')),created_at INTEGER NOT NULL,provider_id TEXT);
CREATE TABLE sync_cursors(account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,scope TEXT NOT NULL,cursor TEXT NOT NULL,PRIMARY KEY(account_id,scope));
CREATE TABLE capability_snapshots(account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,scope TEXT NOT NULL,version INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(account_id,scope));
CREATE VIRTUAL TABLE message_search USING fts5(body,content='messages',content_rowid='rowid');
CREATE TRIGGER message_search_insert AFTER INSERT ON messages BEGIN INSERT INTO message_search(rowid,body) VALUES (new.rowid,new.body); END;
CREATE TRIGGER message_search_delete AFTER DELETE ON messages BEGIN INSERT INTO message_search(message_search,rowid,body) VALUES ('delete',old.rowid,old.body); END;
CREATE TRIGGER message_search_update AFTER UPDATE OF body ON messages BEGIN INSERT INTO message_search(message_search,rowid,body) VALUES ('delete',old.rowid,old.body); INSERT INTO message_search(rowid,body) VALUES(new.rowid,new.body); END;
PRAGMA user_version=1;
