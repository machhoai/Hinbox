import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sendText } from "../../connectors/zalo/send.mjs";
import { richZaloMessage } from "../../connectors/zalo/rich.mjs";
const frame = () => ({
  id: randomUUID(),
  threadId: "123",
  threadKind: "group",
  body: "Synthetic text",
});
test("sends selected group mentions and reads only validated metadata from the source", async () => {
  const body = "😀 @Ánh🚀 @Mọi người";
  const mentions = [
    { uid: "101", pos: 3, len: 6 },
    { uid: "-1", pos: 10, len: 10 },
  ];
  const f = { ...frame(), body, mentions };
  let calls = 0;
  const api = {
    sendMessage: async (...args) => {
      calls++;
      assert.deepEqual(args, [{ msg: body, mentions }, "123", 1]);
      return { message: { msgId: "456" } };
    },
  };
  assert.equal((await sendText(api, f)).state, "accepted");
  assert.equal(
    (await sendText(api, { ...f, threadKind: "user" })).state,
    "failed",
  );
  assert.equal(
    (await sendText(api, { ...f, mentions: [{ uid: "101", pos: 3, len: 5 }] }))
      .state,
    "failed",
  );
  assert.equal(calls, 1);
  const source = {
    threadId: "123",
    type: 1,
    data: {
      content: body,
      msgId: "456",
      uidFrom: "101",
      ts: 100,
      mentions: mentions.map((row, type) => ({ ...row, type })),
    },
  };
  assert.deepEqual(
    richZaloMessage(source, new Map(), true).context.mentions,
    mentions,
  );
  source.data.mentions[0].len = 5;
  assert.equal(richZaloMessage(source, new Map()).context.mentions, undefined);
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
test("Zalo sends native style ranges, splitting inbound combined style tokens", async () => {
  const body = "😀 Test\nMục sau";
  const styles = [
    { start: 3, len: 4, st: "b" },
    { start: 3, len: 4, st: "f_20" },
    { start: 0, len: 8, st: "lst_1" },
    { start: 0, len: 8, st: "ind_10" },
  ];
  const wire = [
    { start: 0, len: 7, st: "lst_1,ind_10" },
    { start: 3, len: 4, st: "b,f_20" },
  ];
  let called = 0;
  const api = {
    sendMessage: async (message) => {
      called++;
      assert.deepEqual(message, { msg: body, styles: wire });
      return { message: { msgId: "456" } };
    },
  };
  assert.equal(
    (await sendText(api, { ...frame(), body, styles })).state,
    "accepted",
  );
  assert.equal(
    (
      await sendText(api, {
        ...frame(),
        body,
        styles: [{ start: 1, len: 2, st: "b" }],
      })
    ).state,
    "failed",
  );
  assert.equal(called, 1);
  const source = {
    threadId: "123",
    type: 1,
    data: {
      content: body,
      msgId: "456",
      uidFrom: "101",
      ts: 100,
      propertyExt: { textProperties: JSON.stringify({ styles: wire }) },
    },
  };
  assert.deepEqual(richZaloMessage(source, new Map()).context.zaloStyles, [
    { start: 0, len: 7, st: "lst_1" },
    { start: 0, len: 7, st: "ind_10" },
    ...styles.slice(0, 2),
  ]);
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
