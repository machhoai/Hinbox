"""Preserve phone rows locally without inventing routable provider identities."""
import hashlib
import json
from decode import decode


def archive_entry(row, own_short):
    reason = 'unmapped_conversation'
    stable = dict(row)
    # A local hash is an archive key only, never a provider message ID.
    identity_fields=('kind','shortThread','SenderId','TimeStamp','MsgType','MsgContent','CliMsgId','BinNet','TTL')
    raw = {k: (row.get(k).hex() if isinstance(row.get(k), bytes) else row.get(k)) for k in identity_fields}
    source_id=str(row['GlbMsgId'])
    local_id = source_id if source_id not in ('','0','-1') else hashlib.sha256(json.dumps(raw, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()
    stable['GlbMsgId'] = local_id
    stable['TimeStamp'] = max(1, row['TimeStamp'] or 0)
    try:
        content = decode(stable)
    except (ValueError, UnicodeError) as error:
        reason = str(error)[:100] or 'unsupported_source_row'
        content = {'body': '[Bản ghi lịch sử không thể hiển thị an toàn]', 'contentType': 'unsupported', 'attachments': []}
    sender = str(row['SenderId'])
    self_sent = sender == own_short
    return {'reason': reason, 'message': {
        'threadId': row['shortThread'], 'kind': row['kind'], 'sourceId': local_id,
        'sourceTime': max(0, row['TimeStamp'] or 0), 'senderSource': 'mobile:' + sender,
        'senderName': 'Bạn' if self_sent else 'Người gửi chưa có tên', 'selfSent': self_sent,
        'body': content['body'], 'contentType': content['contentType'], 'attachments': content['attachments'],
    }}
