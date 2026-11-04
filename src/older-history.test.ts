import { afterEach, expect, it, vi } from "vitest";
import { olderHistoryPage } from "./older-history";
import type { Message } from "./contracts";
const calls = vi.hoisted(() => ({
  messagePage: vi.fn(),
  messages: vi.fn(),
  fetchMessengerHistory: vi.fn(),
  messengerConnection: vi.fn(),
}));
vi.mock("./api", () => ({ api: calls }));
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});
const row = (id: string, time: number): Message => ({
  id,
  sourceTime: time,
  body: "Synthetic",
  selfSent: false,
  fixture: false,
  contentType: "text",
});
it("uses local pages before requesting platform history", async () => {
  calls.messagePage.mockResolvedValue([row("older", 10)]);
  const result = await olderHistoryPage(
    "chat",
    row("cursor", 20),
    true,
    new AbortController().signal,
  );
  expect(result.rows[0].id).toBe("older");
  expect(calls.fetchMessengerHistory).not.toHaveBeenCalled();
});
it("waits for a durable older page rather than treating dispatch as completion", async () => {
  vi.useFakeTimers();
  calls.messagePage
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([row("older", 10)]);
  calls.fetchMessengerHistory.mockResolvedValue(undefined);
  calls.messengerConnection.mockResolvedValue({
    phase: "connected",
    historyState: "loading",
  });
  const pending = olderHistoryPage(
    "chat",
    row("cursor", 20),
    true,
    new AbortController().signal,
  );
  await vi.advanceTimersByTimeAsync(1500);
  expect((await pending).rows[0].id).toBe("older");
  expect(calls.fetchMessengerHistory).toHaveBeenCalledExactlyOnceWith(
    "chat",
    20,
  );
});
it("reports a missing encrypted page and never retries it automatically", async () => {
  vi.useFakeTimers();
  calls.messagePage.mockResolvedValue([]);
  calls.fetchMessengerHistory.mockResolvedValue(undefined);
  calls.messengerConnection.mockResolvedValue({
    phase: "connected",
    historyState: "partial",
  });
  const pending = olderHistoryPage(
    "chat",
    row("cursor", 20),
    true,
    new AbortController().signal,
  );
  await vi.advanceTimersByTimeAsync(1500);
  expect((await pending).notice).toContain("PIN");
  expect(calls.fetchMessengerHistory).toHaveBeenCalledTimes(1);
});
it("cancels page polling when switching away from the conversation", async () => {
  vi.useFakeTimers();
  calls.messagePage.mockResolvedValue([]);
  calls.fetchMessengerHistory.mockResolvedValue(undefined);
  const controller = new AbortController();
  const pending = olderHistoryPage(
    "chat",
    row("cursor", 20),
    true,
    controller.signal,
  );
  const rejected = expect(pending).rejects.toMatchObject({
    name: "AbortError",
  });
  await vi.advanceTimersByTimeAsync(1);
  controller.abort();
  await rejected;
  expect(calls.messengerConnection).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
it("does not invent remote Zalo history support", async () => {
  calls.messagePage.mockResolvedValue([]);
  const result = await olderHistoryPage(
    "chat",
    row("cursor", 20),
    false,
    new AbortController().signal,
  );
  expect(result.rows).toEqual([]);
  expect(calls.fetchMessengerHistory).not.toHaveBeenCalled();
});
