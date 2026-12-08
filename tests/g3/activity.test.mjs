import assert from "node:assert/strict";
import test from "node:test";
import { normalizeZaloMessage } from "../../connectors/zalo/normalize.mjs";
import { zaloReceipts } from "../../connectors/zalo/rich.mjs";
import { executeZaloOperation } from "../../connectors/zalo/operations.mjs";
test("phone self messages use actual own UID and route to recipient rather than self", () => {
  const message = {
    type: 0,
    threadId: "own",
    isSelf: false,
    data: {
      msgId: "message",
      ts: 100,
      uidFrom: "own",
      idTo: "peer",
      content: "Synthetic",
    },
  };
  const row = normalizeZaloMessage(message, new Map(), false, "own");
  assert.equal(row.selfSent, true);
  assert.equal(row.threadId, "peer");
  assert.equal(row.senderName, "Bạn");
  assert.equal(
    normalizeZaloMessage(
      { ...message, type: 1, threadId: "group" },
      new Map(),
      false,
      "own",
    ).threadId,
    "group",
  );
});
test("seen events distinguish our other device from peer receipts", () => {
  const rows = zaloReceipts(
    {
      type: 0,
      threadId: "peer",
      data: { realMsgId: "real", msgId: "local", seenUids: ["own", "peer"] },
    },
    "read",
    "own",
  );
  assert.deepEqual(
    rows.map((r) => [r.sourceId, r.selfRead]),
    [
      ["local", true],
      ["real", true],
      ["local", false],
      ["real", false],
    ],
  );
});
test("read operation batches provider seen events without sending chat text", async () => {
  const batches = [];
  const result = await executeZaloOperation(
    {
      getOwnId: () => "own",
      sendSeenEvent: async (rows, type) => batches.push([rows, type]),
    },
    {
      id: "ae9ac3ec-e9b9-4d8e-80f7-e47357ab95f5",
      operation: "read",
      threadId: "peer",
      threadKind: "user",
      body: "",
      readMessages: Array.from({ length: 60 }, (_, i) => ({
        context: {
          read: { msgId: String(i), cliMsgId: String(i + 1), uidFrom: "peer" },
        },
      })),
    },
    null,
    new AbortController().signal,
  );
  assert.equal(result.state, "accepted");
  assert.deepEqual(
    batches.map((b) => b[0].length),
    [50, 10],
  );
  assert.equal(batches[0][0][0].idTo, "own");
});
