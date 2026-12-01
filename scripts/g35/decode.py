"""Decode only evidenced mobile content shapes; never resolve local paths."""
import json
from urllib.parse import urlsplit
from tlv import fields, one, optional

KINDS = {0: "text", 3: "image", 4: "image", 6: "audio", 19: "video", 22: "file"}
HOSTS = ("zadn.vn", "zdn.vn", "dlfl.vn", "zaloapp.com", "zalo.me", "zaloapp.com.vn")


def mobile_call(net):
    """Decode the call action and call parameters from a type-12 mobile row."""
    try:
        content = optional(net, 6)
        if content is None:
            return None
        action = optional(content, 45)
        if action not in (b"recommened.calltime", b"recommened.misscall",
                          b"recommened.receivecall", b"recommened.calling"):
            return None
        raw = optional(content, 46)
        if not raw or len(raw) > 16384:
            return None
        params = json.loads(raw)
    except (ValueError, UnicodeError):
        return None
    if not isinstance(params, dict) or type(params.get("calltype")) is not int or params["calltype"] not in (0, 1):
        return None
    medium = "video" if params["calltype"] == 1 else "thoại"
    if action == b"recommened.misscall":
        status = {1: " · Máy bận", 3: " bị từ chối", 4: " đã hủy", 5: " đã hủy"}
        reason = params.get("reason")
        return f"Cuộc gọi {medium}" + (status.get(reason, " nhỡ") if type(reason) is int else " nhỡ")
    seconds = params.get("duration")
    if type(seconds) is int and 0 < seconds <= 9007199254740991:
        minutes, remainder = divmod(seconds, 60)
        hours, minutes = divmod(minutes, 60)
        clock = f"{hours}:{minutes:02}:{remainder:02}" if hours else f"{minutes}:{remainder:02}"
        return f"Gọi {medium} {clock}"
    direction = {b"recommened.receivecall": " đến", b"recommened.calling": " đi"}.get(action, "")
    return f"Cuộc gọi {medium}{direction}"


def safe_media_url(value):
    if not isinstance(value, str) or len(value) > 8192:
        raise ValueError("INVALID_MEDIA_URL")
    url = urlsplit(value)
    if url.scheme != "https" or url.username or url.password or url.port not in [None, 443] or not any(url.hostname == host or (url.hostname or "").endswith("." + host) for host in HOSTS):
        raise ValueError("INVALID_MEDIA_URL")
    return value


def decode(row):
    if row["TTL"]:
        raise ValueError("EXPIRING_MESSAGE_EXCLUDED")
    if str(row["GlbMsgId"]) in ["0", "", "-1"] or row["TimeStamp"] <= 0:
        raise ValueError("UNSTABLE_MESSAGE_ID")
    net = row["BinNet"]
    header = one(net, 5)
    # Special control/system variants are not normal text or media.
    if int.from_bytes(one(header, 30), "big") != 0:
        raise ValueError("SPECIAL_MESSAGE_EXCLUDED")
    if row["MsgType"] == 12 and (call := mobile_call(net)):
        return {"body": call, "contentType": "call", "attachments": [], "mediaState": "none"}
    kind = KINDS.get(row["MsgType"], "unsupported")
    body = row["MsgContent"] if kind == "text" else {
        "image": "[Hình ảnh]", "video": "[Video]", "audio": "[Âm thanh]", "file": "[Tệp đính kèm]",
    }.get(kind, "[Nội dung lịch sử chưa hỗ trợ]")
    if kind=='unsupported':
        # The mobile snapshot also stores group notices, link/card captions and
        # other platform-specific messages as literal text. Preserve that text
        # after the normal-header/TTL checks; never interpret it as HTML/code.
        text=row['MsgContent']
        if row['MsgType']==10:body='[Nhãn dán]'
        elif isinstance(text,str)and text and '\0'not in text and len(text.encode('utf8'))<=32000:body=text
    if not isinstance(body, str) or not body or '\0' in body or len(body.encode("utf8")) > 32000:
        raise ValueError("INVALID_MESSAGE_BODY")
    attachments = []
    if kind in ["image", "video", "audio", "file"]:
        # Some albums contain repeated content blocks. Keep descriptors separate.
        for _, content in [(n, v) for n, v in fields(net) if n == 6]:
            href = optional(content, 48)
            if not href:
                continue
            try:
                href = safe_media_url(href.decode("utf8"))
            except (ValueError, UnicodeError):
                continue
            params = {}
            raw = optional(content, 46)
            if raw and len(raw) < 16384:
                try:
                    params = json.loads(raw)
                    if not isinstance(params, dict):
                        params = {}
                except (ValueError, UnicodeError):
                    pass
            title = optional(content, 47)
            name = title.decode("utf8", errors="replace")[:256] if title else body
            size = params.get("fileSize")
            if not isinstance(size, int) or isinstance(size, bool) or size < 0 or size > 9007199254740991:
                size = None
            attachments.append({"sourceKey":str(len(attachments)),"kind":kind,"name":name,"size":size,"mime":None,"descriptor":{"type":"url","url":href}})
            if len(attachments)>20:
                raise ValueError("ATTACHMENT_LIMIT")
    return {"body":body,"contentType":kind,"attachments":attachments,"mediaState":"descriptor_unverified" if attachments else "reference_only" if kind in ["image","video","audio","file"] else "none"}
