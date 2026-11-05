"""Build inbox history using account-bound, server-resolved mobile identities."""
from collections import Counter
import hashlib,json
from archive_decode import archive_entry
from decode import decode


def prepare_mapped(rows,identity,own_id,own_short,anchor_mapping):
    if identity.get('version')!=1 or identity.get('ownId')!=own_id or identity.get('ownShort')!=own_short or identity.get('method')!='znoise-reverse-verified' or identity['users'].get(own_short)!=own_id:
        raise ValueError('IDENTITY_ACCOUNT_MISMATCH')
    tables={'user':identity['users'],'group':identity['groups']}
    for (kind,short),remote in anchor_mapping['threads'].items():
        if tables[kind].get(short)!=remote:raise ValueError('IDENTITY_ANCHOR_CONFLICT')
    for short,remote in anchor_mapping['senders'].items():
        if identity['users'].get(short)!=remote:raise ValueError('SENDER_ANCHOR_CONFLICT')
    messages=[];archive=[];excluded=Counter();media=Counter();seen={};conflicts=set()
    for row in rows:
        short=row['shortThread'];remote=tables[row['kind']].get(short);sender=identity['users'].get(str(row['SenderId']))
        if not remote or not sender:
            archive.append(archive_entry(row,own_short));excluded['unmapped_identity']+=1;continue
        source=str(row['GlbMsgId']);time=row['TimeStamp'] or 0
        try:content=decode(row)
        except ValueError as error:
            fallback=archive_entry(row,own_short)['message']
            content={'body':fallback['body'],'contentType':fallback['contentType'],'attachments':fallback['attachments'],'mediaState':'reference_only'}
            if source in ('','0','-1')or time<=0:source='mobile-local:'+fallback['sourceId']
            excluded[str(error)]+=1
        message={'threadId':remote,'kind':row['kind'],'sourceId':source,'sourceTime':max(0,time),
                 'senderSource':'zalo:'+sender,'senderName':'Bạn'if sender==own_id else identity['profiles'].get(sender)or'Người gửi Zalo',
                 'selfSent':sender==own_id,'body':content['body'],'contentType':content['contentType'],'attachments':content['attachments']}
        unique=(message['kind'],remote,source)
        fingerprint=(time,sender,message['body'],message['contentType'])
        if unique in seen:
            if seen[unique]!=fingerprint:conflicts.add(unique)
            else:excluded['duplicate_in_source']+=1
            continue
        seen[unique]=fingerprint;messages.append(message);media[content['mediaState']]+=1
    # Ambiguous source IDs stay in the protected export; never target a guessed
    # remote message for a reply/reaction/recall.
    messages=[m for m in messages if(m['kind'],m['threadId'],m['sourceId'])not in conflicts]
    if conflicts:raise ValueError('CONFLICTING_SOURCE_MESSAGE_IDS')
    return messages,archive,dict(excluded),dict(media)
