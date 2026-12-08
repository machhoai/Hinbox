"""Read a protected mobile transfer in memory; emit structural counts only.

Research only: no writes to the application DB and no message bodies in output.
Algorithm reference: PR #269 issuecomment-4368174622 and its DECRYPTION.md.
"""
import base64
import ctypes
from ctypes import wintypes
import json
import lzma
from app_paths import mobile_run_directory
import re
import sqlite3
import sys

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes


class Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_ubyte))]


def unprotect(path):
    data = base64.b64decode(path.read_text(encoding="utf8"), validate=True)
    source = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    output = Blob()
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    crypt.CryptUnprotectData.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    crypt.CryptUnprotectData.restype = wintypes.BOOL
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    if not crypt.CryptUnprotectData(ctypes.byref(Blob(len(data), source)), None, None, None, None, 0, ctypes.byref(output)):
        raise ValueError("DPAPI_FAILED")
    try:
        return json.loads(ctypes.string_at(output.data, output.size))
    finally:
        ctypes.memset(output.data, 0, output.size)
        kernel.LocalFree(output.data)


def protect_json(value):
    data = json.dumps(value, ensure_ascii=False).encode("utf8")
    source = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    output = Blob()
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    crypt.CryptProtectData.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    crypt.CryptProtectData.restype = wintypes.BOOL
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    if not crypt.CryptProtectData(ctypes.byref(Blob(len(data), source)), None, None, None, None, 0, ctypes.byref(output)):
        raise ValueError("DPAPI_FAILED")
    try:
        return base64.b64encode(ctypes.string_at(output.data, output.size)).decode("ascii")
    finally:
        kernel.LocalFree(output.data)


def decrypt_transfer(data, key):
    if data["info"]["public_key"] != key["publicKey"]:
        raise ValueError("KEY_MISMATCH")
    private = serialization.load_pem_private_key(key["privateKey"].encode(), password=None)
    secret = private.decrypt(base64.b64decode(data["info"]["encrypted_key"], validate=True), padding.PKCS1v15())
    if len(secret) != 32:
        raise ValueError("UNSUPPORTED_RSA_PAYLOAD")
    aes_key = secret.hex().upper()[:32].encode("ascii")
    encrypted = base64.b64decode(data["bytes"], validate=True)
    marker = bytes.fromhex("0000000200000020")
    footer = encrypted.find(marker, max(0, len(encrypted) - 4096))
    if footer < 16:
        raise ValueError("UNRECOGNIZED_FOOTER")
    end = footer // 16 * 16
    plain = bytearray()
    for offset in range(0, end, 65536):
        decryptor = Cipher(algorithms.AES(aes_key), modes.CBC(bytes(16))).decryptor()
        plain.extend(decryptor.update(encrypted[offset:min(offset + 65536, end)]) + decryptor.finalize())
    if plain[:6] != b"ZDB4.0":
        raise ValueError("UNRECOGNIZED_PLAINTEXT")
    return plain


def parse_toc(plain, xz_offset):
    if len(plain) < 22 or plain[:7] != b"ZDB4.0\x01":
        raise ValueError("UNSUPPORTED_ZDB_HEADER")
    count = int.from_bytes(plain[14:18], "big")
    if count < 1 or count > 100000:
        raise ValueError("INVALID_ENTRY_COUNT")
    cursor = 18
    total = 0
    entries = []
    names = set()
    for _ in range(count):
        if cursor + 4 > xz_offset:
            raise ValueError("TOC_TRUNCATED")
        length = int.from_bytes(plain[cursor:cursor+4], "big")
        cursor += 4
        if length < 4 or length > 128 or cursor + length + 4 > xz_offset:
            raise ValueError("TOC_NAME_INVALID")
        name = bytes(plain[cursor:cursor+length]).decode("ascii")
        cursor += length
        size = int.from_bytes(plain[cursor:cursor+4], "big")
        cursor += 4
        if name in names or not re.fullmatch(r"(?:group_)?\d+\.db", name) or size < 512:
            raise ValueError("UNSUPPORTED_TOC_ENTRY")
        names.add(name)
        entries.append((name, total, size))
        total += size
    if cursor != xz_offset:
        raise ValueError("TOC_BOUNDARY_MISMATCH")
    return entries, total


def inspect(plain):
    # Only claim decompression when XZ integrity succeeds. TOC parsing remains research.
    xz = b"\xfd7zXZ\x00"
    position = plain.find(xz)
    if position < 0:
        return {"format": "ZDB4.0", "xz_valid": False, "read": False}
    entries, expected_size = parse_toc(plain, position)
    decoder = lzma.LZMADecompressor(memlimit=256 * 1024 * 1024)
    body = decoder.decompress(bytes(plain[position:]), max_length=512 * 1024 * 1024)
    if not decoder.eof:
        raise ValueError("XZ_INCOMPLETE_OR_LIMIT")
    if len(body) != expected_size:
        raise ValueError("TOC_SIZE_MISMATCH")
    databases = []
    for name, offset, toc_size in entries:
        if body[offset:offset+16] != b"SQLite format 3\x00":
            raise ValueError("SQLITE_MAGIC_MISMATCH")
        if offset + 100 > len(body):
            raise ValueError("SQLITE_HEADER_TRUNCATED")
        page_size = int.from_bytes(body[offset+16:offset+18], "big")
        if page_size == 1:
            page_size = 65536
        pages = int.from_bytes(body[offset+28:offset+32], "big")
        size = page_size * pages
        if page_size < 512 or page_size > 65536 or page_size & (page_size - 1) or not pages or offset + size > len(body) or size != toc_size:
            raise ValueError("SQLITE_SIZE_INVALID")
        db = sqlite3.connect(":memory:")
        try:
            snapshot = bytearray(body[offset:offset+size])
            # deserialize cannot open an external WAL. Use rollback mode on this
            # in-memory inspection copy; quick_check must still pass. Missing WAL
            # records remain a limitation, never evidence of complete history.
            wal_header = snapshot[18:20] == b"\x02\x02"
            if wal_header:
                snapshot[18:20] = b"\x01\x01"
            db.deserialize(bytes(snapshot))
            db.execute("PRAGMA trusted_schema=OFF")
            db.execute("PRAGMA query_only=ON")
            ok = db.execute("PRAGMA quick_check").fetchone()[0] == "ok"
            tables = db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            counts = {}
            columns = {}
            message_stats = {}
            for (table,) in tables:
                # Schema only, and aggregate counts: never return values from messages.
                if table in ["ChatContent", "ApiSafe", "MigrateFootPrint"]:
                    counts[table] = db.execute('SELECT count(*) FROM "' + table + '"').fetchone()[0]
                    columns[table] = [row[1] for row in db.execute('PRAGMA table_info("' + table + '")')]
            if "ChatContent" in counts:
                times = db.execute('SELECT min(TimeStamp), max(TimeStamp) FROM ChatContent').fetchone()
                message_stats = {"oldest": times[0], "newest": times[1],
                    "types": dict(db.execute('SELECT MsgType, count(*) FROM ChatContent GROUP BY MsgType').fetchall()),
                    "content_storage": dict(db.execute('SELECT typeof(MsgContent), count(*) FROM ChatContent GROUP BY typeof(MsgContent)').fetchall())}
            databases.append({"kind": "group" if name.startswith("group_") else "user", "quick_check": ok, "wal_header": wal_header, "rows": counts, "columns": columns, "message_stats": message_stats})
        finally:
            db.close()
    return {"format": "ZDB4.0", "xz_valid": True, "decompressed_bytes": len(body), "databases": databases, "read": False, "mapped": False, "imported": False}


def summarize(result):
    dbs = result.get("databases", [])
    result = {key: value for key, value in result.items() if key != "databases"}
    result.update({"sqlite_databases": len(dbs), "quick_check_passed": sum(db["quick_check"] for db in dbs),
        "chat_rows": sum(db["rows"].get("ChatContent", 0) for db in dbs),
        "user_databases": sum(db["kind"] == "user" for db in dbs),
        "group_databases": sum(db["kind"] == "group" for db in dbs),
        "wal_headers": sum(db["wal_header"] for db in dbs),
        "toc_verified": bool(dbs), "schema_read": bool(dbs), "content_decoded": False})
    times = [db["message_stats"][field] for db in dbs for field in ["oldest", "newest"] if isinstance(db.get("message_stats", {}).get(field), (int, float))]
    if times:
        result["oldest_source_time"] = min(times)
        result["newest_source_time"] = max(times)
    return result


def main():
    run = sys.argv[1] if len(sys.argv) == 2 else ""
    if not re.fullmatch(r"[a-f0-9-]{36}", run):
        raise ValueError("RUN_ID_REQUIRED")
    root = mobile_run_directory(run)
    key = unprotect(root / "transfer-key.dpapi")
    files = list((root / "staging").glob("*.dpapi"))
    if len(files) != 1:
        raise ValueError("ONE_STAGED_FILE_REQUIRED")
    plain = decrypt_transfer(unprotect(files[0]), key)
    try:
        result = summarize(inspect(plain))
        (root / "inspection-evidence.json").write_text(json.dumps(result, indent=2), encoding="utf8")
        print(json.dumps(result))
    finally:
        plain[:] = bytes(len(plain))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Driver/provider exceptions can contain private values. Fixed codes only.
        code = str(error) if re.fullmatch(r"[A-Z_]{3,60}", str(error)) else "INSPECTION_FAILED"
        print(json.dumps({"code": code}))
        sys.exit(1)
