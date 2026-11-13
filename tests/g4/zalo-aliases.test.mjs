import assert from "node:assert/strict";
import test from "node:test";
import { readZaloAliases } from "../../connectors/zalo/aliases.mjs";

const signal = new AbortController().signal;
const first = Array.from({ length: 100 }, (_, i) => ({
  userId: String(i + 1),
  alias: "Tên trùng",
}));

test("reads all alias pages by ID, including distinct people with identical aliases", async () => {
  const calls = [];
  const rows = await readZaloAliases(
    {
      async getAliasList(count, page) {
        calls.push([count, page]);
        return {
          updateTime: "snapshot",
          items: page === 1 ? first : [{ userId: "101", alias: " Bạn " }],
        };
      },
    },
    signal,
  );
  assert.deepEqual(calls, [
    [100, 1],
    [100, 2],
  ]);
  assert.equal(rows.length, 101);
  assert.deepEqual(rows.at(-1), { sourceId: "101", alias: "Bạn" });
});

test("a duplicate, changed revision or invalid UID rejects the entire snapshot", async () => {
  for (const response of [
    { updateTime: "snapshot", items: [first[0]] },
    { updateTime: "other", items: [] },
    { updateTime: "snapshot", items: [{ userId: 101, alias: "Bạn" }] },
  ]) {
    await assert.rejects(
      readZaloAliases(
        {
          async getAliasList(_count, page) {
            return page === 1
              ? { updateTime: "snapshot", items: first }
              : response;
          },
        },
        signal,
      ),
      /ALIAS_/,
    );
  }
});
