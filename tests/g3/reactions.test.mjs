import assert from "node:assert/strict";
import test from "node:test";
import { executeReaction } from "../../connectors/zalo/reactions.mjs";
import { executeZaloOperation } from "../../connectors/zalo/operations.mjs";
import { zaloPatches } from "../../connectors/zalo/rich.mjs";
test("Zalo sends exactly the requested repetitions and preserves distinct icons", async () => {
  const calls = [];
  const api = {
    addReaction: async (icon) => {
      calls.push(icon);
      return {};
    },
  };
  await executeReaction(
    api,
    { reactionPlan: { emoji: "❤️", count: 3, remove: false, restore: [] } },
    {},
    new AbortController().signal,
  );
  await executeReaction(
    api,
    { reactionPlan: { emoji: "👍", count: 2, remove: false, restore: [] } },
    {},
    new AbortController().signal,
  );
  assert.deepEqual(calls, [
    "/-heart",
    "/-heart",
    "/-heart",
    "/-strong",
    "/-strong",
  ]);
});
test("selective removal clears own reactions then restores only the other known icons/counts", async () => {
  const calls = [];
  await executeReaction(
    {
      addReaction: async (icon) => {
        calls.push(icon);
        return {};
      },
    },
    {
      reactionPlan: {
        emoji: "❤️",
        count: 1,
        remove: true,
        restore: [{ emoji: "👍", count: 2 }],
      },
    },
    {},
    new AbortController().signal,
  );
  assert.deepEqual(calls, ["", "/-strong", "/-strong"]);
});
test("partial repeated mutation becomes unknown and never retries the failed call", async () => {
  let calls = 0;
  const result = await executeZaloOperation(
    {
      addReaction: async () => {
        if (++calls === 2) throw Error("ambiguous");
        return {};
      },
    },
    {
      id: "ae9ac3ec-e9b9-4d8e-80f7-e47357ab95f5",
      operation: "reaction",
      threadId: "peer",
      threadKind: "user",
      body: JSON.stringify({ emoji: "❤️", count: 5, remove: false }),
      targetMessageId: "1",
      context: { cliMsgId: "2" },
      reactionPlan: { emoji: "❤️", count: 5, remove: false, restore: [] },
    },
    null,
    new AbortController().signal,
  );
  assert.equal(calls, 2);
  assert.equal(result.state, "unknown");
});
test("events retain identity for replay dedup and recognize own UID from another device", () => {
  const event = {
    threadId: "own",
    isSelf: false,
    isGroup: false,
    data: {
      actionId: "action",
      msgId: "event",
      uidFrom: "own",
      idTo: "peer",
      ts: "100",
      content: { rMsg: [{ gMsgID: "base" }], rIcon: "/-heart", rType: 5 },
    },
  };
  const [row] = zaloPatches(event, "reaction", "own");
  assert.equal(row.eventId, "action");
  assert.equal(row.threadId, "peer");
  assert.equal(row.mine, true);
  assert.equal(row.actorName, "Bạn");
});
