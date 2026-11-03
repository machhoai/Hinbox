import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConversationPane } from "./ConversationPane";
const calls = vi.hoisted(() => ({
  messages: vi.fn().mockResolvedValue([]),
  draft: vi.fn().mockResolvedValue("Synthetic draft"),
  queueText: vi.fn(),
  outbox: vi.fn().mockResolvedValue([]),
}));
vi.mock("../api", () => ({ api: calls, errorText: () => "Lỗi thử nghiệm" }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("queues a connected Zalo draft once and clears only after durable acceptance", async () => {
  let accept!: (value: string) => void;
  calls.queueText.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        accept = resolve;
      }),
  );
  render(
    <ConversationPane
      conversation={{
        id: "live",
        platform: "zalo",
        title: "Synthetic",
        preview: "",
        updatedAt: 1,
        unread: 0,
        kind: "group",
        fixture: false,
      }}
      canSend
      onError={vi.fn()}
    />,
  );
  const send = screen.getByRole("button", { name: "Gửi" });
  const draft = screen.getByLabelText("Bản nháp riêng cho hội thoại");
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  fireEvent.click(send);
  expect(calls.queueText).toHaveBeenCalledTimes(1);
  expect(calls.queueText).toHaveBeenCalledWith(
    "live",
    "Synthetic draft",
    expect.any(String),
  );
  expect(draft).toHaveValue("Synthetic draft");
  accept("accepted");
  await waitFor(() => expect(draft).toHaveValue(""));
});
