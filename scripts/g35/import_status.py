import json
import os
from pathlib import Path
import sqlite3
path=Path(os.environ['LOCALAPPDATA'])/'dev.unifiedinbox.desktop/inbox.sqlite3'
db=sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)
print(json.dumps({'queued_outbox':db.execute("SELECT count(*) FROM outbox WHERE state='queued'").fetchone()[0],
 'queued_send_operations':db.execute("SELECT count(*) FROM operations WHERE state='queued' AND operation NOT IN ('download','read')").fetchone()[0],
 'schema_version':db.execute('PRAGMA user_version').fetchone()[0],
 'messages':db.execute('SELECT count(*) FROM messages').fetchone()[0],
 'jobs_table':db.execute("SELECT count(*) FROM sqlite_master WHERE name='mobile_import_jobs'").fetchone()[0]}))
