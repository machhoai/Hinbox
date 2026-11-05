"""Prepare only identities present in the validated phone export; never log IDs."""
import json,sys
from dataset import load_run,databases
from inspect_transfer import unprotect,protect_json

root,key,entries,body=load_run(sys.argv[1])
info=unprotect(root/'announcement.dpapi')
users={str(info['uid'])};groups=set();threads=set()
for name,db in databases(entries,body):
    group=name.startswith('group_');short=name.removeprefix('group_').removesuffix('.db')
    (groups if group else users).add(short);threads.add(('group'if group else'user',short))
    users.update(str(row[0])for row in db.execute('SELECT DISTINCT SenderId FROM ChatContent'))
if len(users)>10000 or len(groups)>10000 or any(not v.isdigit()or not 1<=len(v)<=20 for v in users|groups):
    raise ValueError('INVALID_MOBILE_IDENTITIES')
(root/'mobile-identities.dpapi').write_text(protect_json({'version':1,'ownId':key['ownId'],'ownShort':str(info['uid']),'users':sorted(users),'groups':sorted(groups)}),encoding='utf8')
print(json.dumps({'users':len(users),'groups':len(groups),'threads':len(threads)}))
