import assert from "node:assert/strict";
import test from "node:test";
import { normalizeZaloMessage } from "../../connectors/zalo/normalize.mjs";
const incoming = {
  type: 0,
  threadId: "123",
  isSelf: false,
  data: {
    msgId: "77",
    ts: "1793668200000",
    dName: "Người gửi",
    content: "Nội dung thử",
  },
};
test("preserves provider identifiers and source time without credentials", () => {
  const row = normalizeZaloMessage(incoming);
  assert.equal(row.threadId, "123");
  assert.equal(row.sourceId, "77");
  assert.equal(row.sourceTime, 1793668200000);
  assert.equal(row.body, "Nội dung thử");
  assert.equal(row.historical, false);
  assert.equal(row.selfSent, false);
  assert.equal("cookie" in row, false);
});
test("group title comes from group metadata rather than sender name", () => {
  const message = { ...incoming, type: 1 };
  assert.equal(
    normalizeZaloMessage(message, new Map([["group:123", "Nhóm thử"]]), true)
      .title,
    "Nhóm thử",
  );
  assert.equal(normalizeZaloMessage(message).title, "Nhóm 123");
  assert.equal(normalizeZaloMessage(message, new Map(), true).historical, true);
});
test("attachment placeholders never copy media URLs or unknown raw payloads", () => {
  const row = normalizeZaloMessage({
    ...incoming,
    data: {
      ...incoming.data,
      msgType: "chat.photo",
      content: { href: "https://private.invalid/file", secret: "hidden" },
    },
  });
  assert.equal(row.body, "[Hình ảnh]");
  assert.equal(row.contentType, "image");
  assert.equal(JSON.stringify(row).includes("private.invalid"), false);
});
test("rejects messages missing reliable IDs/time instead of inventing IDs", () => {
  assert.equal(
    normalizeZaloMessage({
      ...incoming,
      data: { ...incoming.data, msgId: "" },
    }),
    null,
  );
  assert.equal(
    normalizeZaloMessage({
      ...incoming,
      data: { ...incoming.data, ts: "invalid" },
    }),
    null,
  );
  assert.equal(normalizeZaloMessage({ ...incoming, threadId: "../x" }), null);
});

test("keeps group sender distinct from the conversation title", () => {
  const row = normalizeZaloMessage(
    { ...incoming, type: 1, data: { ...incoming.data, uidFrom: "peer" } },
    new Map([
      ["group:123", "Group title"],
      ["user:peer", "Peer display name"],
    ]),
  );
  assert.equal(row.title, "Group title");
  assert.equal(row.senderName, "Peer display name");
  const self = normalizeZaloMessage({ ...incoming, isSelf: true });
  assert.equal(self.senderName, "Bạn");
});
