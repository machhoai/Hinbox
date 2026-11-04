"""Length-bounded reader for BinNet's big-endian tag/length/value records."""
def fields(data):
    if not isinstance(data, bytes) or len(data) > 1024 * 1024:
        raise ValueError("TLV_LIMIT")
    result = []
    offset = 0
    while offset < len(data):
        if len(result) >= 1024 or offset + 8 > len(data):
            raise ValueError("TLV_TRUNCATED")
        tag = int.from_bytes(data[offset:offset+4], "big")
        size = int.from_bytes(data[offset+4:offset+8], "big")
        offset += 8
        if tag > 10000 or size > len(data) - offset:
            raise ValueError("TLV_INVALID")
        result.append((tag, data[offset:offset+size]))
        offset += size
    return result


def one(data, tag):
    values = [value for number, value in fields(data) if number == tag]
    if len(values) != 1:
        raise ValueError("TLV_FIELD_NOT_UNIQUE")
    return values[0]


def optional(data, tag):
    values = [value for number, value in fields(data) if number == tag]
    if len(values) > 1:
        raise ValueError("TLV_FIELD_NOT_UNIQUE")
    return values[0] if values else None
