"""Prepare history only for existing, ID-anchored conversations. No name matching."""
from collections import Counter,defaultdict
import hashlib
import json
import sys
from dataset import load_run,databases
from inspect_transfer import unprotect,protect_json
from correlate import correlate,append_anchor
from decode import decode
from archive_decode import archive_entry
from mapped_plan import prepare_mapped

root,key,entries,body=load_run(sys.argv[1])
app=unprotect(root/'app-reference.dpapi')
if app['ownId']!=key['ownId']:
    raise ValueError('ACCOUNT_MISMATCH')
rows=[]
for name,db in databases(entries,body):
    kind='group' if name.startswith('group_') else 'user'
    short=name.removeprefix('group_').removesuffix('.db')
    for row in db.execute('SELECT * FROM ChatContent'):
        rows.append(dict(row)|{'kind':kind,'shortThread':short})
mapping=correlate(rows,app['messages'],key['ownId'])
announcement=unprotect(root/'announcement.dpapi')
own_short=str(announcement['uid'])
if announcement['public_key']!=key['publicKey'] or not own_short.isdigit():
    raise ValueError('TRANSFER_ACCOUNT_BINDING_FAILED')
if '--mapped-all' in sys.argv[2:]:
    identity=unprotect(root/'mobile-identity-map.dpapi')
    messages,archive,excluded,media=prepare_mapped(rows,identity,key['ownId'],own_short,mapping)
    dataset=hashlib.sha256((key['publicKey']+str(announcement['checksum_code'])+':mapped-v1').encode()).hexdigest()
    plan={'version':3,'dataset':dataset,'accountSourceId':key['ownId'],'proofs':[],'messages':messages,'archiveMessages':archive}
    (root/'import-plan.dpapi').write_text(protect_json(plan),encoding='utf8')
    evidence={'source_rows':len(rows),'prepared_messages':len(messages),'mapped_threads':len({(m['kind'],m['threadId'])for m in messages}),
              'mapped_users':len(identity['users']),'mapped_groups':len(identity['groups']),'archive_rows':len(archive),'excluded':excluded,'media':media,
              'identity_method':identity['method'],'create_conversations':True,'imported':False}
    (root/'mapping-evidence.json').write_text(json.dumps(evidence,indent=2),encoding='utf8');print(json.dumps(evidence));sys.exit(0)
reference_index=defaultdict(list)
for ref in app['messages']:
    reference_index[(ref['sourceId'],ref['sourceTime'],ref['kind'])].append(ref)
proofs={}; labels=defaultdict(set)
for row in rows:
    target=mapping['threads'].get((row['kind'],row['shortThread']))
    if not target:
        continue
    source=str(row['GlbMsgId'])
    refs=reference_index.get((source,row['TimeStamp'],row['kind']),[])
    if len({r['threadId']for r in refs})!=1 or not refs or refs[0]['threadId']!=target:
        continue
    ref=refs[0]
    if row['MsgType']==0 and ref['body']!=row['MsgContent']:
        continue
    proof=proofs.setdefault((row['kind'],row['shortThread']),{'threadId':target,'kind':row['kind'],'anchors':[]})
    append_anchor(proof['anchors'],{'sourceId':source,'sourceTime':row['TimeStamp'],'bodyHash':hashlib.sha256(ref['body'].encode('utf8')).hexdigest()})
    if ref.get('senderName') and ref['senderName']!='Bạn':
        labels[str(row['SenderId'])].add(ref['senderName'])
messages=[];excluded=Counter();seen={};conflicts=set();media=Counter();archive=[]
archive_all='--archive-unmatched' in sys.argv[2:]
for row in rows:
    proof=proofs.get((row['kind'],row['shortThread']))
    if not proof or len(proof['anchors'])<2:
        excluded['unmapped_conversation']+=1
        if archive_all:archive.append(archive_entry(row,own_short))
        continue
    try:
        content=decode(row)
    except ValueError as error:
        excluded[str(error)]+=1
        if archive_all:archive.append(archive_entry(row,own_short))
        continue
    sender=str(row['SenderId'])
    if not sender.isdigit() or not 1<=len(sender)<=20:
        excluded['invalid_source_sender']+=1;continue
    self_sent=sender==own_short
    label=next(iter(labels[sender])) if len(labels[sender])==1 else 'Người gửi chưa có tên'
    message={'threadId':proof['threadId'],'kind':row['kind'],'sourceId':str(row['GlbMsgId']),'sourceTime':row['TimeStamp'],
      'senderSource':'mobile:'+sender,'senderName':'Bạn' if self_sent else label,'selfSent':self_sent,
      'body':content['body'],'contentType':content['contentType'],'attachments':content['attachments']}
    unique=(message['kind'],message['threadId'],message['sourceId'])
    fingerprint=(message['sourceTime'],message['senderSource'],message['body'],message['contentType'])
    if unique in seen:
        if seen[unique]!=fingerprint:conflicts.add(unique)
        else:excluded['duplicate_in_source']+=1
        continue
    seen[unique]=fingerprint;messages.append(message);media[content['mediaState']]+=1
messages=[m for m in messages if (m['kind'],m['threadId'],m['sourceId'])not in conflicts]
excluded['conflicting_source_id']+=len(conflicts)
dataset=hashlib.sha256((key['publicKey']+str(announcement['checksum_code'])).encode()).hexdigest()
verified_proofs=[p for p in proofs.values()if len(p['anchors'])>=2]
plan={'version':2 if archive_all else 1,'dataset':dataset,'accountSourceId':key['ownId'],'proofs':verified_proofs,'messages':messages}
if archive_all:plan['archiveMessages']=archive
(root/'import-plan.dpapi').write_text(protect_json(plan),encoding='utf8')
evidence={'anchors':mapping['anchors'],'matched_existing_conversations':len(verified_proofs),'prepared_messages':len(messages),
 'thread_conflicts':mapping['thread_conflicts'],'excluded':dict(excluded),'media':dict(media),
 'sender_policy':'original account-scoped mobile ID; labels only from exact message matches; no name-based identity merge',
 'archive_rows':len(archive),'archive_threads':len({(a['message']['kind'],a['message']['threadId'])for a in archive}),
 'create_conversations':False,'imported':False}
(root/'mapping-evidence.json').write_text(json.dumps(evidence,indent=2),encoding='utf8')
print(json.dumps(evidence))
