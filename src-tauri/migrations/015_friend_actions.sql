CREATE TABLE friend_actions (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('send','accept','reject','undo')),
 message TEXT NOT NULL DEFAULT '',
 state TEXT NOT NULL CHECK(state IN ('queued','sending','not_dispatched','acknowledged','unknown')),
 flags INTEGER CHECK(flags BETWEEN 0 AND 7),
 updated_at INTEGER NOT NULL
);
CREATE INDEX friend_actions_queue ON friend_actions(account_id,state,updated_at,id);
CREATE INDEX friend_actions_peer ON friend_actions(account_id,source_id,state,updated_at);
PRAGMA user_version=15;
