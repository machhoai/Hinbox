"""Create one consistent local backup before the authorized history import."""
import json
import os
from pathlib import Path
import sqlite3
target=Path('.g35/import-before/inbox.sqlite3')
if target.exists():
    raise ValueError('BACKUP_ALREADY_EXISTS')
target.parent.mkdir(parents=True,exist_ok=True)
source=Path(os.environ['LOCALAPPDATA'])/'dev.unifiedinbox.desktop/inbox.sqlite3'
db=sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)
with sqlite3.connect(target)as backup:
    db.backup(backup)
    if backup.execute('PRAGMA quick_check').fetchone()[0]!='ok':
        raise ValueError('BACKUP_CHECK_FAILED')
db.close()
print(json.dumps({'backup_created':True,'quick_check':'ok'}))
