-- Both attachment views look up the latest download result, including finished
-- and failed operations. The active-download partial index cannot serve that query.
CREATE INDEX IF NOT EXISTS download_history_latest
 ON operations(target_id, created_at DESC, id DESC)
 WHERE operation='download';
PRAGMA user_version=14;
