CREATE TABLE reaction_events (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 thread_id TEXT NOT NULL, kind TEXT NOT NULL, source_id TEXT NOT NULL,
 actor_id TEXT NOT NULL, event_id TEXT NOT NULL, emoji TEXT NOT NULL,
 actor_name TEXT NOT NULL, mine INTEGER NOT NULL, source_time INTEGER NOT NULL,
 PRIMARY KEY(account_id,thread_id,kind,source_id,actor_id,event_id)
);
CREATE INDEX reaction_event_target ON reaction_events(account_id,thread_id,kind,source_id,source_time);
INSERT INTO reaction_events SELECT c.account_id,c.source_id,c.kind,m.source_id,r.actor_id,'legacy',r.reaction,r.actor_name,r.mine,r.source_time FROM reactions r JOIN messages m ON m.id=r.message_id JOIN conversations c ON c.id=m.conversation_id JOIN accounts a ON a.id=c.account_id WHERE a.platform='zalo';
PRAGMA user_version=6;
