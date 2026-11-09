CREATE TABLE friend_request_sync (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 direction TEXT NOT NULL CHECK(direction IN ('incoming','outgoing')),
 request_id TEXT NOT NULL UNIQUE,
 state TEXT NOT NULL CHECK(state IN ('queued','syncing','ready','failed')),
 updated_at INTEGER NOT NULL,
 last_success INTEGER,
 PRIMARY KEY(account_id,direction)
);
CREATE TABLE friend_requests (
 contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 direction TEXT NOT NULL CHECK(direction IN ('incoming','outgoing')),
 display_name TEXT NOT NULL,
 profile_name TEXT NOT NULL,
 message TEXT NOT NULL,
 source_time INTEGER,
 PRIMARY KEY(contact_id,direction)
);
PRAGMA user_version=13;
