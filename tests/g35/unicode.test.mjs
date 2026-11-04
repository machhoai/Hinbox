import test from "node:test";
import assert from "node:assert/strict";
import { dpapi } from "../../scripts/g0/private.mjs";
test(
  "DPAPI shell transport preserves Vietnamese and Unicode punctuation without best-fit conversion",
  { skip: process.platform !== "win32" },
  async () => {
    const value = JSON.stringify({
      text: 'Tiếng Việt: “Đồng bộ” — ảnh 📷; kí tự \u0085 \u2028 \u2029; xuống dòng\n"trích dẫn"',
    });
    const stored = await dpapi("protect", value);
    assert.equal(await dpapi("unprotect", stored), value);
  },
);
