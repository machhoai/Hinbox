import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  validateInfo,
  stageTransfer,
  stageTransferWithRetry,
} from "../../scripts/g35/staging.mjs";
import { authenticatedTransferFetch } from "../../scripts/g35/download.mjs";
const bytes = Buffer.from("synthetic encrypted transfer");
const info = {
  public_key: "test",
  url: "https://files.zalo.me/transfer",
  encrypted_key: "opaque",
  file_size: bytes.length,
  checksum_code: createHash("md5").update(bytes).digest("hex"),
  file_name: "../../escape",
};
test("a newly announced but temporarily unavailable download is retried without another phone request", async () => {
  const root = await mkdtemp(join(tmpdir(), "g35-retry-"));
  let calls = 0;
  const waits = [];
  try {
    const result = await stageTransferWithRetry(
      info,
      "test",
      async () => "sealed",
      new AbortController().signal,
      async () =>
        ++calls === 1
          ? new Response(null, { status: 404 })
          : new Response(bytes),
      root,
      { wait: async (ms) => waits.push(ms) },
    );
    assert.equal(result.bytes, bytes.length);
    assert.equal(calls, 2);
    assert.deepEqual(waits, [1000]);
    assert.equal((await readdir(root)).length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("unsafe, corrupt and unauthorized transfers are never retried", async () => {
  for (const [response, expected] of [
    [new Response(null, { status: 403 }), "TRANSFER_DOWNLOAD_FAILED"],
    [new Response(Buffer.alloc(bytes.length)), "TRANSFER_CHECKSUM_MISMATCH"],
  ]) {
    let calls = 0;
    await assert.rejects(
      stageTransferWithRetry(
        info,
        "test",
        async () => "sealed",
        new AbortController().signal,
        async () => {
          calls++;
          return response;
        },
        undefined,
        {
          wait: async () => {
            throw Error("Unexpected retry");
          },
        },
      ),
      new RegExp(expected),
    );
    assert.equal(calls, 1);
  }
});
test("authenticated download confines the Web cookie to the exact transfer URL", async () => {
  const data = { ...info, url: "https://trans-bin.zaloapp.com/opaque" };
  let calls = 0;
  const fetcher = authenticatedTransferFetch(
    {
      cookie: {
        getCookieString: async (origin) => {
          assert.equal(origin, "https://chat.zalo.me/");
          return "synthetic-cookie";
        },
      },
      userAgent: "fixture",
    },
    "test",
    data,
    async (url, options) => {
      calls++;
      assert.equal(String(url), data.url);
      assert.equal(options.redirect, "error");
      assert.equal(options.headers.cookie, "synthetic-cookie");
      return new Response(bytes);
    },
  );
  await fetcher(new URL(data.url), {});
  await assert.rejects(
    fetcher(new URL("https://trans-bin.zaloapp.com/other"), {}),
  );
  assert.equal(calls, 1);
  assert.throws(() => authenticatedTransferFetch({}, "test", info));
});
test("rejects unrelated keys, unsafe destinations and unbounded descriptors", () => {
  assert.throws(() => validateInfo(info, "other"));
  for (const url of [
    "http://files.zalo.me/x",
    "https://zalo.me.evil.test/x",
    "https://127.0.0.1/x",
    "https://user:pass@files.zalo.me/x",
    "https://files.zalo.me:444/x",
  ])
    assert.throws(() => validateInfo({ ...info, url }, "test"));
  for (const file_size of [0, -1, 1.2, 300 * 1024 * 1024])
    assert.throws(() => validateInfo({ ...info, file_size }, "test"));
  assert.throws(() =>
    validateInfo({ ...info, checksum_code: "unknown" }, "test"),
  );
});
test("validates bytes then seals metadata and ignores remote file names", async () => {
  const root = await mkdtemp(join(tmpdir(), "g35-"));
  try {
    let sealed = false;
    const result = await stageTransfer(
      info,
      "test",
      async (value) => {
        assert.equal(JSON.parse(value).bytes, bytes.toString("base64"));
        sealed = true;
        return "sealed";
      },
      new AbortController().signal,
      async (_, options) => {
        assert.equal(options.redirect, "error");
        assert.equal(options.headers, undefined);
        return new Response(bytes);
      },
      root,
    );
    assert.equal(sealed, true);
    assert.equal(result.imported, false);
    assert.equal(result.read, false);
    const files = await readdir(root);
    assert.equal(files.length, 1);
    assert.match(files[0], /^[\da-f-]+\.dpapi$/);
    assert.equal(await readFile(join(root, files[0]), "utf8"), "sealed");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("corruption, truncation, excess bytes, cancellation and seal failure leave no staging", async () => {
  const root = await mkdtemp(join(tmpdir(), "g35-"));
  try {
    for (const payload of [
      Buffer.from("bad"),
      Buffer.alloc(bytes.length),
      Buffer.alloc(bytes.length + 1),
    ]) {
      await assert.rejects(
        stageTransfer(
          info,
          "test",
          async () => "sealed",
          new AbortController().signal,
          async () => new Response(payload),
          root,
        ),
      );
    }
    const abort = new AbortController();
    abort.abort();
    await assert.rejects(
      stageTransfer(
        info,
        "test",
        async () => "sealed",
        abort.signal,
        async () => new Response(bytes),
        root,
      ),
    );
    await assert.rejects(
      stageTransfer(
        info,
        "test",
        async () => {
          throw new Error("disk full");
        },
        new AbortController().signal,
        async () => new Response(bytes),
        root,
      ),
    );
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
