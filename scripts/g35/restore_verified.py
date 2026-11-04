"""Restore the verified trial after explicit user request; preserve observed DB."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3

trial=Path('.g35/import-trial').resolve()
app=(Path(os.environ['LOCALAPPDATA'])/'dev.unifiedinbox.desktop').resolve()
observed=Path('.g35/reset-observed.sqlite3').resolve()
if observed.exists():
    raise ValueError('OBSERVED_BACKUP_ALREADY_EXISTS')
source=sqlite3.connect((trial/'inbox.sqlite3').as_uri()+'?mode=ro',uri=True)
current=sqlite3.connect(app/'inbox.sqlite3')
if current.execute('SELECT count(*) FROM messages').fetchone()[0]!=0:
    raise ValueError('CURRENT_STORE_CHANGED_DO_NOT_OVERWRITE')
with sqlite3.connect(observed)as saved:
    current.backup(saved)
keys={r[0].split('@',1)[0] for r in source.execute('SELECT private_key FROM attachments WHERE private_key IS NOT NULL')}
keys.update(r[0]for r in source.execute('SELECT vault_key FROM message_contexts'))
source_vault=(trial/'sessions').resolve()
dest_vault=(app/'sessions').resolve()
dest_vault.mkdir(exist_ok=True)
copied=0
for key in keys:
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}',key):
        raise ValueError('INVALID_PRIVATE_REFERENCE')
    src=(source_vault/(key+'.dpapi')).resolve()
    dest=(dest_vault/(key+'.dpapi')).resolve()
    if src.parent!=source_vault or dest.parent!=dest_vault:
        raise ValueError('INVALID_PRIVATE_PATH')
    if dest.exists():
        if hashlib.sha256(dest.read_bytes()).digest()!=hashlib.sha256(src.read_bytes()).digest():
            raise ValueError('PRIVATE_REFERENCE_CONFLICT')
    else:
        shutil.copyfile(src,dest)
        copied+=1
source.backup(current)
result={'restored':True,'schema_version':current.execute('PRAGMA user_version').fetchone()[0],
 'messages':current.execute('SELECT count(*) FROM messages').fetchone()[0],
 'conversations':current.execute('SELECT count(*) FROM conversations').fetchone()[0],
 'private_files_copied':copied,'quick_check':current.execute('PRAGMA quick_check').fetchone()[0]}
current.close();source.close()
print(json.dumps(result))
