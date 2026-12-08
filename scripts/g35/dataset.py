"""Validated, in-memory access to a mobile research snapshot. Never logs records."""
import lzma
from app_paths import mobile_run_directory
import sqlite3
from inspect_transfer import unprotect, decrypt_transfer, parse_toc, inspect


def load_run(run):
    root = mobile_run_directory(run)
    key = unprotect(root / "transfer-key.dpapi")
    files = list((root / "staging").glob("*.dpapi"))
    if len(files) != 1:
        raise ValueError("ONE_STAGED_FILE_REQUIRED")
    plain = decrypt_transfer(unprotect(files[0]), key)
    inspect(plain)  # validate XZ, TOC boundaries, every DB and schema first
    start = plain.find(b"\xfd7zXZ\x00")
    entries, total = parse_toc(plain, start)
    body = lzma.decompress(bytes(plain[start:]), memlimit=256 * 1024 * 1024)
    if len(body) != total:
        raise ValueError("SIZE_MISMATCH")
    plain[:] = bytes(len(plain))
    return root, key, entries, body


def databases(entries, body):
    for name, offset, size in entries:
        db = sqlite3.connect(":memory:")
        db.row_factory = sqlite3.Row
        snapshot = bytearray(body[offset:offset+size])
        if snapshot[18:20] == b"\x02\x02":
            snapshot[18:20] = b"\x01\x01"
        try:
            db.deserialize(bytes(snapshot))
            db.execute("PRAGMA trusted_schema=OFF")
            db.execute("PRAGMA query_only=ON")
            if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise ValueError("CORRUPT_MOBILE_DB")
            yield name, db
        finally:
            db.close()
