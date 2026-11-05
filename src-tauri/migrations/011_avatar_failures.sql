ALTER TABLE avatar_cache ADD COLUMN error_code TEXT;
-- Retry previous negative results once with the improved metadata/URL fallbacks.
UPDATE avatar_cache SET checked_at=0,retry_after=0,state='idle',request_id=NULL
WHERE state='unavailable';
PRAGMA user_version=11;
