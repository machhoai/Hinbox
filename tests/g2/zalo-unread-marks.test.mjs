import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAES } from "../../node_modules/zca-js/dist/utils.js";
import {
  clearObservedUnreadMark,
  createUnreadMarkReader,
  normalizeUnreadMarks,
} from "../../connectors/zalo/unread-marks.mjs";

test("preserves numeric Zalo conversation IDs before conversion", async () => {
  const key = Buffer.alloc(16, 7).toString("base64");
  const ids = String.raw`{"convsUser":[{"id":1234567891234567890,"ts":100}],"convsGroup":[]}`;
  const data = encodeAES(
    key,
    JSON.stringify({ error_code: 0, data: { data: ids } }),
  );
  const api = {
    zpwServiceMap: { conversation: ["https://zalo.invalid"] },
    custom(name, handler) {
      this[name] = (props) =>
        handler({
          props,
          ctx: { secretKey: key },
          utils: {
            makeURL: (url) => url,
            encodeAES: () => "fixture",
            request: async (url, options) => {
              assert.equal(url, "https://zalo.invalid/api/conv/getUnreadMark");
              options.signal.throwIfAborted();
              return Response.json({ error_code: 0, data });
            },
          },
        });
    },
  };
  const read = createUnreadMarkReader(api);
  assert.deepEqual(await read(AbortSignal.timeout(1000)), [
    { threadId: "1234567891234567890", kind: "user", markedAt: 100 },
  ]);
  assert.throws(
    () => normalizeUnreadMarks({ convsUser: [] }),
    /INVALID_UNREAD_MARKS/,
  );
});

test("clears only the mark observed when the user read the conversation", async () => {
  const removed = [];
  const api = { removeUnreadMark: async (...args) => removed.push(args) };
  const frame = {
    id: "read",
    threadId: "123",
    threadKind: "group",
    body: "100",
  };
  const signal = AbortSignal.timeout(1000);
  const read = (markedAt) => async () => [
    { threadId: "123", kind: "group", markedAt },
  ];
  assert.equal(
    (await clearObservedUnreadMark(api, read(101), frame, signal)).state,
    "accepted",
  );
  assert.deepEqual(removed, []);
  assert.equal(
    (await clearObservedUnreadMark(api, read(100), frame, signal)).state,
    "accepted",
  );
  assert.deepEqual(removed, [["123", 1]]);
});
