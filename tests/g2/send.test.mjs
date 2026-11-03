import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sendText } from "../../connectors/zalo/send.mjs";
const frame = () => ({
  id: randomUUID(),
  threadId: "123",
  threadKind: "group",
  body: "Synthetic text",
});
test("text sends to exact thread and group type and returns source ID", async () => {
  const f = frame();
  const result = await sendText(
    {
      sendMessage: async (...args) => {
        assert.deepEqual(args, [f.body, "123", 1]);
        return { message: { msgId: "456" } };
      },
    },
    f,
  );
  assert.equal(result.state, "accepted");
  assert.equal(result.providerId, "456");
});
test("ambiguous provider failure never retries or exposes errors", async () => {
  let calls = 0;
  const result = await sendText(
    {
      sendMessage: async () => {
        calls++;
        throw Error("PRIVATE");
      },
    },
    frame(),
  );
  assert.equal(calls, 1);
  assert.equal(result.state, "unknown");
  assert.equal(JSON.stringify(result).includes("PRIVATE"), false);
});
test("invalid destination rejected before provider; unsafe numeric ID remains unknown", async () => {
  let calls = 0;
  const api = {
    sendMessage: async () => {
      calls++;
      return { message: { msgId: Number.MAX_SAFE_INTEGER + 1 } };
    },
  };
  assert.equal(
    (await sendText(api, { ...frame(), threadId: "../x" })).state,
    "failed",
  );
  assert.equal(calls, 0);
  assert.equal((await sendText(api, frame())).state, "unknown");
});
