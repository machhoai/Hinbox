import test from "node:test";
import assert from "node:assert/strict";
import { streamZaloFriends } from "../../connectors/zalo/contacts.mjs";
const row = (id) => ({
  userId: String(id),
  displayName: "Bạn bè",
  zaloName: "Tên",
  avatar: "https://private.invalid",
  phoneNumber: "private",
});
const batch = (start = 1) =>
  Array.from({ length: 200 }, (_, i) => row(start + i));
async function run(api, options) {
  const pages = [];
  await streamZaloFriends(
    api,
    "run",
    async (p) => pages.push(p),
    new AbortController().signal,
    options,
  );
  return pages;
}
test("friends walk beyond old ten-page name-cache limit and emit only needed fields with source completion", async () => {
  const calls = [];
  const result = await run({
    getAllFriends: async (count, page) => {
      calls.push([count, page]);
      return page <= 11 ? batch((page - 1) * 200 + 1) : [row(2300)];
    },
  });
  assert.equal(result.length, 12);
  assert.equal(result[10].done, false);
  assert.equal(result[11].done, true);
  assert.deepEqual(calls[11], [200, 12]);
  assert.deepEqual(Object.keys(result[0].contacts[0]).sort(), [
    "displayName",
    "profileName",
    "sourceId",
  ]);
  assert.equal(JSON.stringify(result).includes("private"), false);
});
test("repeated page and server page limit fail instead of falsely reconciling friend removal", async () => {
  const repeated = await run({ getAllFriends: async () => batch() });
  assert.equal(repeated.length, 2);
  assert.equal(repeated[1].errorCode, "stalled");
  const limit = await run(
    { getAllFriends: async (_, p) => batch(p * 200) },
    { maxPages: 2 },
  );
  assert.equal(limit[2].errorCode, "limited");
  assert.equal(limit[2].page, 3);
});
test("partial error or malformed payload uses fixed failure and never emits a successful final snapshot", async () => {
  for (const final of [
    null,
    [row(0)],
    [{ userId: 123 }],
    Array(201).fill(row(1)),
    "exception",
    "null-exception",
  ]) {
    const pages = await run({
      getAllFriends: async (_, page) => {
        if (page === 1) return batch();
        if (final === "exception")
          throw new Error("cookie=private; phone=private");
        if (final === "null-exception") throw null;
        return final;
      },
    });
    assert.equal(pages.at(-1).errorCode, "request_failed");
    assert.equal(JSON.stringify(pages).includes("private"), false);
  }
});
test("429 retries only the affected page once and preserves completion semantics", async () => {
  const rateLimit = Object.assign(
    new Error("Request failed with status code 429"),
    {
      name: "ZcaApiError",
    },
  );
  for (const recovers of [true, false]) {
    const calls = [];
    const api = {
      async getAllFriends(_, page) {
        calls.push(page);
        if (page === 1) return batch();
        if (recovers && calls.length === 3) return [row(201)];
        throw rateLimit;
      },
    };
    const pages = await run(api, { rateLimitDelay: 0 });
    assert.deepEqual(calls, [1, 2, 2]);
    assert.equal(pages[0].done, false);
    assert.equal(pages[1].done, true);
    assert.equal(pages[1].contacts.length, recovers ? 1 : 0);
    assert.equal(pages[1].errorCode, recovers ? null : "limited");
  }
});
test("cancellation and timeout discard a late SDK response without retry or second listener", async () => {
  let resolve;
  const pending = new Promise((r) => {
    resolve = r;
  });
  let calls = 0;
  const api = {
    getAllFriends: () => {
      calls++;
      return pending;
    },
  };
  const pages = [];
  const abort = new AbortController();
  const operation = streamZaloFriends(
    api,
    "run",
    async (p) => pages.push(p),
    abort.signal,
  );
  abort.abort();
  await operation;
  resolve([row(1)]);
  await new Promise((r) => setImmediate(r));
  assert.equal(pages.length, 0);
  const timed = await run(
    { getAllFriends: () => new Promise(() => {}) },
    { timeout: 5 },
  );
  assert.equal(timed[0].errorCode, "request_failed");
  assert.equal(calls, 1);
});
