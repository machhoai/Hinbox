import { renderHook, act, waitFor, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useConversationActivity } from "./useConversationActivity";
import type { Message } from "../contracts";
const calls = vi.hoisted(() => ({
  read: vi.fn().mockResolvedValue(null),
}));
vi.mock("../rich-api", () => ({ richApi: calls }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
const message = (id: string): Message => ({
  id,
  body: "Synthetic",
  sourceTime: 100,
  selfSent: false,
  contentType: "text",
  fixture: false,
  senderName: "Peer",
});
it("preserves the viewport when an older page is prepended", async () => {
  const node = document.createElement("div");
  Object.defineProperty(node, "scrollHeight", {
    value: 1000,
    configurable: true,
  });
  const base = {
    conversationId: "chat",
    messages: [message("newer")],
    ready: false,
    enabled: false,
    query: "",
    onError: vi.fn(),
  };
  const { result, rerender } = renderHook(
    (props) => useConversationActivity(props),
    { initialProps: base },
  );
  act(() => result.current.setTimeline(node));
  rerender({ ...base, ready: true });
  node.scrollTop = 20;
  act(() => result.current.hold());
  const previous = result.current.metrics();
  Object.defineProperty(node, "scrollHeight", {
    value: 1600,
    configurable: true,
  });
  rerender({
    ...base,
    ready: true,
    messages: [message("old"), message("newer")],
  });
  act(() => result.current.restoreOlder(previous.height, previous.top));
  await waitFor(() => expect(node.scrollTop).toBe(620));
});
it("opens at the newest message, preserves a scrolled-up view, and follows again near bottom", () => {
  const node = document.createElement("div");
  Object.defineProperties(node, {
    scrollHeight: { value: 1000, configurable: true },
    clientHeight: { value: 100 },
  });
  const base = {
    conversationId: "chat",
    messages: [message("one")],
    ready: false,
    enabled: false,
    query: "",
    onError: vi.fn(),
  };
  const { result, rerender } = renderHook(
    (props) => useConversationActivity(props),
    { initialProps: base },
  );
  act(() => result.current.setTimeline(node));
  rerender({ ...base, ready: true });
  expect(node.scrollTop).toBe(1000);
  node.scrollTop = 200;
  act(() => result.current.onScroll());
  rerender({
    ...base,
    ready: true,
    messages: [message("one"), message("two")],
  });
  expect(node.scrollTop).toBe(200);
  node.scrollTop = 900;
  act(() => result.current.onScroll());
  Object.defineProperty(node, "scrollHeight", { value: 1200 });
  rerender({ ...base, ready: true, messages: [message("three")] });
  expect(node.scrollTop).toBe(1200);
});
it("only marks read while foreground", async () => {
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  renderHook(() =>
    useConversationActivity({
      conversationId: "chat",
      messages: [message("binary")],
      ready: true,
      enabled: true,
      query: "",
      onError: vi.fn(),
    }),
  );
  expect(calls.read).not.toHaveBeenCalled();
  vi.mocked(document.hasFocus).mockReturnValue(true);
  act(() => window.dispatchEvent(new Event("focus")));
  await waitFor(() =>
    expect(calls.read).toHaveBeenCalledWith("chat", "binary"),
  );
});
