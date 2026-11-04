import { expect, it } from "vitest";
import {
  joinsMessages,
  bubblePosition,
  MESSAGE_GROUP_GAP_MS,
} from "./message-grouping";
import type { Message } from "./contracts";
const base: Message = {
  id: "one",
  body: "Synthetic",
  sourceTime: new Date(2026, 10, 4, 12).getTime(),
  selfSent: false,
  fixture: false,
  contentType: "text",
  senderKey: "peer-a",
  senderName: "Same name",
};
it("groups adjacent messages with the same identity up to five minutes apart", () => {
  expect(
    joinsMessages(
      base,
      {
        ...base,
        id: "two",
        sourceTime: base.sourceTime + MESSAGE_GROUP_GAP_MS,
      },
      "group",
    ),
  ).toBe(true);
  expect(
    joinsMessages(
      base,
      { ...base, sourceTime: base.sourceTime + MESSAGE_GROUP_GAP_MS + 1 },
      "group",
    ),
  ).toBe(false);
  expect(bubblePosition(false, true)).toBe("first");
  expect(bubblePosition(true, true)).toBe("middle");
  expect(bubblePosition(true, false)).toBe("last");
  expect(bubblePosition(false, false)).toBe("single");
});
it("never merges peers solely because display names match", () => {
  expect(joinsMessages(base, { ...base, senderKey: "peer-b" }, "group")).toBe(
    false,
  );
  expect(
    joinsMessages(
      { ...base, senderKey: undefined },
      { ...base, senderKey: undefined },
      "group",
    ),
  ).toBe(false);
  expect(
    joinsMessages(
      { ...base, senderKey: undefined },
      { ...base, senderKey: undefined },
      "user",
    ),
  ).toBe(true);
  expect(joinsMessages({ ...base, selfSent: true }, base, "group")).toBe(false);
});
it("breaks grouping at midnight, tombstones and system messages", () => {
  const time = new Date(2026, 10, 4, 23, 59, 59).getTime();
  expect(
    joinsMessages(
      { ...base, sourceTime: time },
      { ...base, sourceTime: time + 2000 },
      "user",
    ),
  ).toBe(false);
  expect(joinsMessages(base, { ...base, contentType: "system" }, "user")).toBe(
    false,
  );
  expect(
    joinsMessages(base, { ...base, sourceTime: base.sourceTime - 1 }, "user"),
  ).toBe(false);
});
