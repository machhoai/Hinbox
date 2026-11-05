import { expect, it } from "vitest";
import type { Conversation } from "./contracts";
import { conversationPreview } from "./conversation-preview";

const base: Conversation = {
  id: "one",
  title: "Nhóm",
  platform: "zalo",
  preview: "Nội dung tin nhắn",
  updatedAt: 1,
  unread: 0,
  kind: "group",
  fixture: false,
};
it.each(["zalo", "messenger"] as const)(
  "formats sender prefixes for %s conversations",
  (platform) => {
    expect(
      conversationPreview({
        ...base,
        platform,
        previewSelfSent: false,
        previewSenderName: "Minh",
      }),
    ).toBe("Minh: Nội dung tin nhắn");
    expect(
      conversationPreview({
        ...base,
        platform,
        previewSelfSent: true,
        previewSenderName: "Tên tài khoản",
      }),
    ).toBe("Bạn: Nội dung tin nhắn");
    expect(
      conversationPreview({
        ...base,
        platform,
        kind: "user",
        previewSelfSent: false,
        previewSenderName: "Minh",
      }),
    ).toBe("Nội dung tin nhắn");
    expect(
      conversationPreview({
        ...base,
        platform,
        kind: "user",
        previewSelfSent: true,
      }),
    ).toBe("Bạn: Nội dung tin nhắn");
  },
);
it("preserves unknown previews and handles unnamed group senders without guessing", () => {
  expect(conversationPreview(base)).toBe(base.preview);
  expect(
    conversationPreview({
      ...base,
      previewSelfSent: false,
      previewSenderName: " ",
    }),
  ).toBe("Người gửi chưa rõ: Nội dung tin nhắn");
  expect(
    conversationPreview({ ...base, preview: "", previewSelfSent: true }),
  ).toBe("");
});
