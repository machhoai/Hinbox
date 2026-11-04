"""Read-only source/app correlation survey. Emits aggregate evidence only."""
from collections import Counter, defaultdict
import json
import os
from pathlib import Path
import sqlite3
import sys
from dataset import load_run, databases

root, key, entries, body = load_run(sys.argv[1])
app = Path(os.environ["LOCALAPPDATA"]) / "dev.unifiedinbox.desktop/inbox.sqlite3"
db = sqlite3.connect(app.as_uri() + "?mode=ro", uri=True)
db.row_factory = sqlite3.Row
accounts = db.execute("SELECT id FROM accounts WHERE platform='zalo' AND source_id=? AND fixture=0", (key["ownId"],)).fetchall()
if len(accounts) != 1:
    raise ValueError("ACCOUNT_NOT_UNIQUE")
account = accounts[0][0]
live = list(db.execute("SELECT m.source_id,m.source_time,m.body,m.content_type,m.self_sent,c.source_id AS thread,c.kind FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.account_id=? AND m.fixture=0", (account,)))
index = defaultdict(list)
for row in live:
    index[row["source_id"]].append(row)
counts = Counter()
types = Counter()
storage = Counter()
json_shapes = Counter()
sender_lengths = Counter()
matches = Counter()
for name, mobile in databases(entries, body):
    kind = "group" if name.startswith("group_") else "user"
    for row in mobile.execute("SELECT * FROM ChatContent"):
        counts[kind] += 1
        types[str(row["MsgType"])] += 1
        content = row["MsgContent"]
        storage[type(content).__name__] += 1
        sender_lengths[str(len(str(row["SenderId"])))] += 1
        try:
            parsed = json.loads(content)
            json_shapes[type(parsed).__name__] += 1
        except (ValueError, TypeError, UnicodeError):
            json_shapes["not_json"] += 1
        candidates = index.get(str(row["GlbMsgId"]), [])
        if candidates:
            matches["global_id"] += 1
            for live_row in candidates:
                matches["same_time"] += int(live_row["source_time"] == row["TimeStamp"])
                matches["same_kind"] += int(live_row["kind"] == kind)
                matches["same_raw_text"] += int(live_row["body"] == content)
result = {"source_rows": dict(counts), "mobile_types": dict(types), "content_storage": dict(storage), "json_shapes": dict(json_shapes), "sender_id_lengths": dict(sender_lengths), "app_reference_messages": len(live), "matches": dict(matches), "imported": False}
(root / "survey-evidence.json").write_text(json.dumps(result, indent=2), encoding="utf8")
print(json.dumps(result))
