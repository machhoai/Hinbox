CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
INSERT INTO app_settings VALUES('media_retention_days','0');
CREATE TABLE attachment_exports(attachment_id TEXT PRIMARY KEY REFERENCES attachments(id) ON DELETE CASCADE,path TEXT NOT NULL);
ALTER TABLE messages ADD COLUMN local_read INTEGER NOT NULL DEFAULT 1;
ALTER TABLE messages ADD COLUMN sender_source TEXT NOT NULL DEFAULT '';
UPDATE messages SET local_read=0 WHERE id IN (
 SELECT ranked.id FROM (SELECT id,conversation_id,row_number() OVER(PARTITION BY conversation_id ORDER BY received_time DESC,id DESC) AS n FROM messages WHERE self_sent=0 AND fixture=0) ranked JOIN conversations c ON c.id=ranked.conversation_id WHERE ranked.n<=c.unread
);
CREATE TABLE conversation_reads(conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,source_time INTEGER NOT NULL,message_id TEXT NOT NULL);
INSERT INTO conversation_reads SELECT c.id,coalesce((SELECT max(source_time) FROM messages WHERE conversation_id=c.id),0),'~' FROM conversations c WHERE c.unread=0;
CREATE TABLE receipt_events(account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,thread_id TEXT NOT NULL,kind TEXT NOT NULL,source_id TEXT NOT NULL DEFAULT '',through_time INTEGER NOT NULL DEFAULT 0,actor_id TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('delivered','read')),PRIMARY KEY(account_id,thread_id,kind,source_id,actor_id,state));
UPDATE operations SET state='cancelled' WHERE operation='download' AND state IN ('queued','sending') AND id NOT IN (SELECT min(id) FROM operations WHERE operation='download' AND state IN ('queued','sending') GROUP BY target_id);
CREATE UNIQUE INDEX active_download ON operations(target_id) WHERE operation='download' AND state IN ('queued','sending');
CREATE INDEX unread_messages ON messages(conversation_id,local_read,self_sent);
PRAGMA user_version=5;
