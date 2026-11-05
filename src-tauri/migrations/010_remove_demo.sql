-- Only explicit fixture flags identify demo data; never match titles or text.
DELETE FROM message_patches WHERE account_id IN (SELECT id FROM accounts WHERE fixture=1);
DELETE FROM messages WHERE fixture=1
 OR conversation_id IN (SELECT c.id FROM conversations c JOIN accounts a ON a.id=c.account_id WHERE c.fixture=1 OR a.fixture=1);
DELETE FROM conversations WHERE fixture=1 OR account_id IN (SELECT id FROM accounts WHERE fixture=1);
DELETE FROM accounts WHERE fixture=1;
PRAGMA user_version=10;
