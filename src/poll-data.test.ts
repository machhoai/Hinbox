import { expect, it } from "vitest";
import type { Message, Snapshot } from "./contracts";
import {
  mergeMessages,
  retainData,
  retainRows,
  retainSnapshot,
} from "./poll-data";

const message = (id: string, time: number): Message => ({
  id,
  sourceTime: time,
  body: id,
  selfSent: false,
  contentType: "text",
  fixture: false,
  senderName: "Person",
  rich: {
    contextAvailable: true,
    replyTo: null,
    replyText: null,
    recalled: false,
    edited: false,
    attachments: [],
    reactions: [],
  },
});
it("keeps unchanged message/page references and older history while merging real edits and new arrivals", () => {
  const old = [message("old", 1), message("latest", 2)];
  expect(mergeMessages(old, structuredClone([old[1]]))).toBe(old);
  const edited = {
    ...old[1],
    body: "edited",
    rich: { ...old[1].rich!, edited: true },
  };
  const next = mergeMessages(old, [message("new", 3), edited]);
  expect(next.map((row) => row.id)).toEqual(["old", "latest", "new"]);
  expect(next[0]).toBe(old[0]);
  expect(next[1]).toBe(edited);
  expect(mergeMessages(next, structuredClone(next))).toBe(next);
});
it("does not hide nested media, receipt or reaction changes", () => {
  const row = message("one", 1),
    current = [row];
  for (const update of [
    { ...row, deliveryState: "read" as const },
    { ...row, rich: { ...row.rich!, recalled: true } },
    {
      ...row,
      rich: {
        ...row.rich!,
        reactions: [
          {
            emoji: "👍",
            count: 2,
            mine: false,
            people: ["Person"],
            myCount: 0,
          },
        ],
      },
    },
  ])
    expect(mergeMessages(current, [update])[0]).toBe(update);
  expect(retainData({ state: "pending" }, { state: "ready" })).toEqual({
    state: "ready",
  });
});
it("replaces removed list rows and preserves objects through reordering", () => {
  const a = { id: "a", unread: 0 },
    b = { id: "b", unread: 1 };
  expect(retainRows([a, b], [{ ...b }, { ...a }])).toEqual([b, a]);
  expect(retainRows([a, b], [{ ...b }])[0]).toBe(b);
});
it("retains snapshots but propagates cursor and metadata changes", () => {
  const snapshot = {
    version: 1,
    schemaVersion: 14,
    fixtureCount: 0,
    storageMode: "sqlite_plaintext_dpapi_secrets",
    conversations: [],
    conversationNext: null,
  } as Snapshot;
  expect(retainSnapshot(snapshot, structuredClone(snapshot))).toBe(snapshot);
  const next = retainSnapshot(snapshot, {
    ...snapshot,
    conversationNext: { id: "next", updatedAt: 1 },
  });
  expect(next).not.toBe(snapshot);
  expect(next.conversations).toBe(snapshot.conversations);
});
