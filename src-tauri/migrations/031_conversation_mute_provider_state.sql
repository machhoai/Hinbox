ALTER TABLE conversation_mutes ADD COLUMN provider_expires_at INTEGER CHECK(provider_expires_at >= -1);
UPDATE conversation_mutes SET provider_expires_at = expires_at WHERE sync_state = 'synced';
