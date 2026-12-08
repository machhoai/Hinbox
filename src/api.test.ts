import { expect, it, vi, beforeEach } from "vitest";
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));
import { api } from "./api";
beforeEach(() => invoke.mockReset());
it("walks inbox cursors, deduplicates rows moved by new activity and preserves the next cursor", async () => {
  const row = {
    id: "one",
    platform: "messenger",
    title: "Synthetic",
    preview: "",
    updatedAt: 100,
    unread: 0,
    kind: "user",
    fixture: false,
  };
  const cursor = { updatedAt: 100, id: "one" };
  invoke
    .mockResolvedValueOnce({
      version: 1,
      schemaVersion: 2,
      storageMode: "sqlite_plaintext_dpapi_secrets",
      fixtureCount: 0,
      conversations: [row],
      conversationNext: cursor,
    })
    .mockResolvedValueOnce({
      conversations: [row, { ...row, id: "two" }],
      next: null,
    })
    .mockResolvedValueOnce([{ ...row, id: "older" }]);
  const snapshot = await api.snapshot(2, ["two", "older"]);
  expect(snapshot.conversations.map((c) => c.id)).toEqual(["one", "two", "older"]);
  expect(snapshot.supplementalConversationIds).toEqual(["older"]);
  expect(snapshot.conversationNext).toBeNull();
  expect(invoke).toHaveBeenNthCalledWith(2, "get_conversation_page", {
    version: 1,
    before: cursor,
  });
  expect(invoke).toHaveBeenNthCalledWith(3, "get_conversations_by_id", {
    version: 1,
    ids: ["older"],
  });
});
it("does not report a successfully loaded inbox page when its IPC call fails", async () => {
  invoke
    .mockResolvedValueOnce({
      version: 1,
      schemaVersion: 2,
      storageMode: "sqlite_plaintext_dpapi_secrets",
      fixtureCount: 0,
      conversations: [],
      conversationNext: { updatedAt: 1, id: "cursor" },
    })
    .mockRejectedValueOnce({ code: "storage_failed" });
  await expect(api.snapshot(2)).rejects.toEqual({ code: "storage_failed" });
});
