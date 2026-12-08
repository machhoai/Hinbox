import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchDatabase } from "./database-updates";
const calls = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
  unlisten: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: calls.invoke,
  isTauri: () => true,
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: calls.listen }));
const stops: Array<() => void> = [];
beforeEach(() => {
  vi.useFakeTimers();
  calls.invoke.mockReset().mockResolvedValue("one");
  calls.listen.mockReset().mockResolvedValue(calls.unlisten);
  calls.unlisten.mockClear();
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
});
const flush = () => vi.advanceTimersByTimeAsync(0);
it("refreshes when a download settles without waiting for the regular poll", async () => {
  const read = vi.fn().mockResolvedValue(undefined);
  const stop = watchDatabase(read);
  await flush();
  const [event, settled] = calls.listen.mock.calls[0];
  expect(event).toBe("media-download-settled");
  calls.invoke.mockResolvedValue("two");
  settled();
  settled();
  await vi.advanceTimersByTimeAsync(30);
  expect(read).toHaveBeenCalledTimes(2);
  expect(calls.invoke).toHaveBeenCalledTimes(2);
  stop();
  await flush();
  expect(calls.unlisten).toHaveBeenCalledOnce();
});
it("shares one revision timer and avoids unchanged heavy reads", async () => {
  const first = vi.fn().mockResolvedValue(undefined),
    second = vi.fn().mockResolvedValue(undefined);
  stops.push(watchDatabase(first));
  await flush();
  stops.push(watchDatabase(second));
  await flush();
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(6000);
  expect(calls.invoke).toHaveBeenCalledTimes(4);
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
  calls.invoke.mockResolvedValue("two");
  await vi.advanceTimersByTimeAsync(2000);
  expect(first).toHaveBeenCalledTimes(2);
  expect(second).toHaveBeenCalledTimes(2);
});
it("retries failed readers and temporary revision failures without requiring a new write", async () => {
  const read = vi
    .fn()
    .mockRejectedValueOnce(new Error("transient"))
    .mockResolvedValue(undefined);
  stops.push(watchDatabase(read));
  await flush();
  await vi.advanceTimersByTimeAsync(2000);
  expect(read).toHaveBeenCalledTimes(2);
  calls.invoke.mockRejectedValueOnce(new Error("offline"));
  await vi.advanceTimersByTimeAsync(2000);
  expect(read).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(2000);
  expect(read).toHaveBeenCalledTimes(3);
});
it("keeps polling an in-progress sync for expiry even when the token is unchanged", async () => {
  const read = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
  stops.push(watchDatabase(read));
  await flush();
  await vi.advanceTimersByTimeAsync(4000);
  expect(read).toHaveBeenCalledTimes(2);
});
it("coalesces refreshes and ignores an old revision result after all consumers unmount", async () => {
  let finish!: () => void;
  const read = vi
    .fn()
    .mockImplementationOnce(
      () => new Promise<void>((resolve) => (finish = resolve)),
    )
    .mockResolvedValue(undefined);
  const stop = watchDatabase(read);
  stops.push(stop);
  await flush();
  calls.invoke.mockResolvedValue("two");
  await vi.advanceTimersByTimeAsync(2000);
  calls.invoke.mockResolvedValue("three");
  await vi.advanceTimersByTimeAsync(2000);
  expect(read).toHaveBeenCalledTimes(1);
  finish();
  await flush();
  expect(read).toHaveBeenCalledTimes(2);
  stop();
  let resolve!: (token: string) => void;
  calls.invoke.mockImplementationOnce(
    () => new Promise<string>((r) => (resolve = r)),
  );
  const stale = vi.fn();
  const old = watchDatabase(stale);
  old();
  const current = vi.fn().mockResolvedValue(undefined);
  stops.push(watchDatabase(current));
  await flush();
  resolve("old");
  await flush();
  expect(stale).not.toHaveBeenCalled();
  expect(current).toHaveBeenCalledTimes(1);
});
