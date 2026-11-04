"""Compare an imported DB to a consistent before snapshot; output counts only."""
import json
from pathlib import Path
import sqlite3
import sys

before=sqlite3.connect(Path(sys.argv[1]).resolve().as_uri()+'?mode=ro',uri=True)
after=sqlite3.connect(Path(sys.argv[2]).resolve().as_uri()+'?mode=ro',uri=True)
before.row_factory=after.row_factory=sqlite3.Row
def rows(db,sql):return [tuple(r)for r in db.execute(sql)]
def count(db,table):return db.execute('SELECT count(*) FROM '+table).fetchone()[0]
conversations_same=rows(before,'SELECT id,account_id,source_id,kind,title,preview,updated_at,unread FROM conversations ORDER BY id')==rows(after,'SELECT id,account_id,source_id,kind,title,preview,updated_at,unread FROM conversations ORDER BY id')
old={r['id']:dict(r)for r in before.execute('SELECT * FROM messages')}
old_unchanged=True
for row in after.execute('SELECT * FROM messages'):
    if row['id']in old:
        old_unchanged &= all(row[key]==value for key,value in old[row['id']].items())
new_read=all(row['local_read']==1 for row in after.execute('SELECT id,local_read FROM messages')if row['id']not in old)
duplicates=after.execute('SELECT count(*) FROM (SELECT conversation_id,source_id,count(*)n FROM messages GROUP BY conversation_id,source_id HAVING n>1)').fetchone()[0]
fk=list(after.execute('PRAGMA foreign_key_check'))
quick=after.execute('PRAGMA quick_check').fetchone()[0]
result={'conversations_unchanged':conversations_same,'existing_message_values_unchanged':old_unchanged,'new_messages_read':new_read,'duplicate_source_keys':duplicates,'foreign_key_violations':len(fk),'quick_check':quick,'messages_before':count(before,'messages'),'messages_after':count(after,'messages'),'conversations_before':count(before,'conversations'),'conversations_after':count(after,'conversations'),'attachments_after':count(after,'attachments')}
print(json.dumps(result))
if not(conversations_same and old_unchanged and new_read and duplicates==0 and not fk and quick=='ok'):
    sys.exit(1)
