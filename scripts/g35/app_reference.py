"""Copy only this app's account reference records, read-only, into DPAPI staging."""
import json
import os
from pathlib import Path
import sqlite3
import sys
from inspect_transfer import unprotect, protect_json

root = Path(".g35/runs") / sys.argv[1]
key = unprotect(root / "transfer-key.dpapi")
path = Path(os.environ.get("UNIFIEDINBOX_APP_DATA",str(Path(os.environ["LOCALAPPDATA"]) / "dev.unifiedinbox.desktop"))) / "inbox.sqlite3"
db = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)
db.execute("PRAGMA query_only=ON")
db.execute("PRAGMA trusted_schema=OFF")
db.row_factory = sqlite3.Row
with db:
    accounts = db.execute("SELECT id FROM accounts WHERE platform='zalo' AND source_id=? AND fixture=0", (key["ownId"],)).fetchall()
    if len(accounts) != 1:
        raise ValueError("ACCOUNT_NOT_UNIQUE")
    columns = [r[1] for r in db.execute("PRAGMA table_info(messages)")]
    sender = "m.sender_source" if "sender_source" in columns else "''"
    sender_name = "m.sender_name" if "sender_name" in columns else "''"
    rows = db.execute("SELECT m.source_id AS sourceId,m.source_time AS sourceTime,m.body,m.content_type AS contentType,m.self_sent AS selfSent," + sender_name + " AS senderName," + sender + " AS sender,c.source_id AS threadId,c.kind,c.title FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.account_id=? AND m.fixture=0", (accounts[0][0],)).fetchall()
    value = {"version": 1, "ownId": key["ownId"], "messages": [dict(r) for r in rows]}
db.close()
(root / "app-reference.dpapi").write_text(protect_json(value), encoding="utf8")
print(json.dumps({"reference_rows": len(rows), "schema_has_sender": "sender_source" in columns}))
