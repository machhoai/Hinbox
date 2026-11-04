import base64
import importlib.util
import lzma
from pathlib import Path
import sqlite3
import unittest

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

spec = importlib.util.spec_from_file_location("mobile_transfer", Path(__file__).resolve().parents[2] / "scripts/g35/inspect_transfer.py")
mobile = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mobile)


def container():
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE ChatContent (SenderId TEXT, CliMsgId TEXT, GlbMsgId TEXT, MsgType INTEGER, TimeStamp INTEGER, MsgContent TEXT)")
    db.execute("INSERT INTO ChatContent VALUES ('synthetic', '1', '2', 1, 1000, 'fixture')")
    data = db.serialize()
    db.close()
    names = [b"123.db", b"group_456.db"]
    header = b"ZDB4.0\x01" + bytes(7) + len(names).to_bytes(4, "big")
    toc = b"".join(len(name).to_bytes(4, "big") + name + len(data).to_bytes(4, "big") for name in names)
    return header + toc + lzma.compress(data * 2)


class TransferTests(unittest.TestCase):
    def test_reads_verified_container_without_importing(self):
        result = mobile.summarize(mobile.inspect(container()))
        self.assertEqual(result["chat_rows"], 2)
        self.assertEqual(result["quick_check_passed"], 2)
        self.assertEqual(result["user_databases"], 1)
        self.assertEqual(result["group_databases"], 1)
        self.assertFalse(result["imported"])
        self.assertFalse(result["content_decoded"])

    def test_rejects_corrupt_toc_and_xz(self):
        good = container()
        corrupt = bytearray(good)
        corrupt[18:22] = (999).to_bytes(4, "big")
        with self.assertRaises(ValueError):
            mobile.inspect(corrupt)
        with self.assertRaises((ValueError, lzma.LZMAError)):
            mobile.inspect(good[:-10])

    def test_decrypts_multiple_chunks_and_checks_key_pair(self):
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        secret = bytes(range(32))
        plain = b"ZDB4.0\x01" + bytes(140000 - 7)
        plain += bytes(-len(plain) % 16)
        encrypted = bytearray()
        for offset in range(0, len(plain), 65536):
            encryptor = Cipher(algorithms.AES(secret.hex().upper()[:32].encode()), modes.CBC(bytes(16))).encryptor()
            encrypted.extend(encryptor.update(plain[offset:offset+65536]) + encryptor.finalize())
        encrypted += bytes.fromhex("0000000200000020") + b"0" * 32
        envelope = {"info": {"public_key": "fixture", "encrypted_key": base64.b64encode(key.public_key().encrypt(secret, padding.PKCS1v15())).decode()}, "bytes": base64.b64encode(encrypted).decode()}
        stored = {"publicKey": "fixture", "privateKey": key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()}
        self.assertEqual(mobile.decrypt_transfer(envelope, stored), plain)
        with self.assertRaisesRegex(ValueError, "KEY_MISMATCH"):
            mobile.decrypt_transfer(envelope, {**stored, "publicKey": "another"})
        with self.assertRaisesRegex(ValueError, "UNRECOGNIZED_FOOTER"):
            mobile.decrypt_transfer({**envelope, "bytes": base64.b64encode(encrypted[:-40]).decode()}, stored)


if __name__ == "__main__":
    unittest.main()
