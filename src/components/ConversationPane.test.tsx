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
  draftMentions: vi.fn().mockResolvedValue([]),
  queueText: vi.fn(),
  saveDraft: vi.fn().mockResolvedValue(undefined),
  outbox: vi.fn().mockResolvedValue([]),
  messagePage: vi.fn().mockResolvedValue([]),
  fetchMessengerHistory: vi.fn().mockResolvedValue(undefined),
  messengerConnection: vi
    .fn()
    .mockResolvedValue({ phase: "connected", historyState: "partial" }),
}));
vi.mock("../api", () => ({ api: calls, errorText: () => "Lỗi thử nghiệm" }));
const richCalls = vi.hoisted(() => ({
  pick: vi.fn().mockResolvedValue([]),
  queue: vi.fn().mockResolvedValue("operation"),
  operations: vi.fn().mockResolvedValue([]),
}));
vi.mock("../rich-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../rich-api")>()),
  inspectMedia: vi.fn(async (file) => file),
  richApi: {
    ...richCalls,
    capabilities: vi.fn().mockResolvedValue({
      album: false,
      media: true,
      reply: true,
      reaction: true,
      edit: true,
      recall: true,
      sticker: false,
      maxBytes: 20,
      cancelUpload: "queued_only",
      cancelDownload: true,
    }),
    read: vi.fn().mockResolvedValue(undefined),
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("sends staged attachments from the composer button and preserves unsent files after partial failure", async () => {
  calls.draft.mockResolvedValueOnce("");
  const one = {
    id: "file-one",
    name: "one.pdf",
    kind: "file",
    mime: "application/pdf",
    size: 2048,
  };
  const two = { ...one, id: "file-two", name: "two.pdf" };
  richCalls.pick.mockResolvedValueOnce([one, two]);
  richCalls.queue
    .mockResolvedValueOnce("accepted")
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce("accepted");
  const error = vi.fn();
  render(
    <ConversationPane
      conversation={{
        id: "attachments",
        platform: "zalo",
        title: "Files",
        preview: "",
        updatedAt: 1,
        unread: 0,
        kind: "user",
        fixture: false,
      }}
      canSend
      onError={error}
    />,
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Thêm tệp" })).toBeEnabled(),
  );
  expect(screen.getByRole("button", { name: "Gửi" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Thêm tệp" }));
  await screen.findByText("two.pdf");
  expect(richCalls.queue).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("button", { name: "Lưu nháp" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
  await waitFor(() => expect(error).toHaveBeenCalled());
  expect(screen.queryByText("one.pdf")).not.toBeInTheDocument();
  expect(screen.getByText("two.pdf")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
  await waitFor(() =>
    expect(screen.queryByText("two.pdf")).not.toBeInTheDocument(),
  );
  expect(richCalls.queue.mock.calls.map((call) => call[4]?.id)).toEqual([
    "file-one",
    "file-two",
    "file-two",
  ]);
  expect(richCalls.queue.mock.calls.map((call) => call[5])).toEqual([
    "file-one",
    "file-two",
    "file-two",
  ]);
  expect(calls.queueText).not.toHaveBeenCalled();
});

it("autosaves typing and uses Enter to send while Ctrl+Enter only adds a line", async () => {
  calls.draft.mockResolvedValueOnce("");
  calls.queueText.mockResolvedValueOnce("accepted");
  render(
    <ConversationPane
      conversation={{
        id: "keyboard",
        platform: "messenger",
        title: "Keys",
        preview: "",
        updatedAt: 1,
        unread: 0,
        kind: "user",
        fixture: false,
      }}
      canSend
      onError={vi.fn()}
    />,
  );
  const input = screen.getByRole("textbox", {
    name: "Bản nháp riêng cho hội thoại",
  }) as HTMLTextAreaElement;
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "Line 1" } });
  expect(calls.saveDraft).toHaveBeenCalledWith("keyboard", "Line 1");
  input.setSelectionRange(6, 6);
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  expect(input).toHaveValue("Line 1\n");
  expect(calls.queueText).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() =>
    expect(calls.queueText).toHaveBeenCalledWith(
      "keyboard",
      "Line 1\n",
      expect.any(String),
    ),
  );
  await waitFor(() => expect(input).toHaveValue(""));
});
it("shows one date separator per visible day, including when searching", async () => {
  const clock = vi
    .spyOn(Date, "now")
    .mockReturnValue(Date.parse("2026-11-05T10:00:00+07:00"));
  const row = {
    id: "old",
    body: "Nội dung cũ",
    sourceTime: Date.parse("2026-11-03T12:00:00+07:00"),
    selfSent: false,
    contentType: "text",
    fixture: false,
  };
  calls.messages.mockResolvedValueOnce([
    row,
    {
      ...row,
      id: "yesterday",
      body: "Nội dung hôm qua",
      sourceTime: Date.parse("2026-11-04T23:59:00+07:00"),
    },
    {
      ...row,
      id: "today",
      body: "Nội dung hôm nay",
      sourceTime: Date.parse("2026-11-05T00:01:00+07:00"),
    },
    {
      ...row,
      id: "today2",
      body: "Nội dung cùng ngày",
      sourceTime: Date.parse("2026-11-05T00:02:00+07:00"),
    },
  ]);
  try {
    render(
      <ConversationPane
        conversation={{
          id: "dated",
          title: "Hội thoại",
          platform: "zalo",
          preview: "",
          updatedAt: 0,
          unread: 0,
          kind: "user",
          fixture: false,
        }}
        onError={vi.fn()}
      />,
    );
    await screen.findByText("Nội dung hôm nay");
    expect(
      screen.getAllByRole("separator").map((node) => node.textContent),
    ).toEqual(["03/11/2026", "Hôm qua", "Hôm nay"]);
    expect(document.getElementById("message-yesterday")).toHaveAttribute(
      "data-message-group-position",
      "single",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Tìm kiếm trong tin nhắn" }),
    );
    fireEvent.change(
      screen.getByRole("textbox", { name: "Tìm trong lịch sử đã tải" }),
      { target: { value: "hôm nay" } },
    );
    expect(screen.getAllByRole("separator")).toHaveLength(1);
    expect(
      screen.getByRole("separator", { name: "Hôm nay" }),
    ).toBeInTheDocument();
  } finally {
    clock.mockRestore();
  }
});
it("loads older messages at the top and coalesces repeated scroll/wheel events", async () => {
  const row = {
    id: "cursor",
    body: "Current synthetic message",
    sourceTime: 20,
    selfSent: false,
    contentType: "text",
    fixture: false,
  };
  calls.messages.mockResolvedValueOnce([row]);
  let finish!: (rows: (typeof row)[]) => void;
  calls.messagePage.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(
    <ConversationPane
      conversation={{
        id: "history",
        platform: "messenger",
        title: "Synthetic",
        preview: "",
        updatedAt: 20,
        unread: 0,
        kind: "user",
        fixture: false,
      }}
      canSend
      onError={vi.fn()}
    />,
  );
  await screen.findByText("Current synthetic message");
  expect(
    screen.queryByText(/Nạp trang lịch sử Messenger/),
  ).not.toBeInTheDocument();
  const timeline = screen.getByTestId("message-timeline");
  fireEvent.scroll(timeline, { target: { scrollTop: 0 } });
  fireEvent.scroll(timeline, { target: { scrollTop: 0 } });
  fireEvent.wheel(timeline, { deltaY: -100 });
  expect(calls.messagePage).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Đang tải tin nhắn cũ…")).toBeInTheDocument();
  finish([
    { ...row, id: "older", sourceTime: 10, body: "Older synthetic message" },
  ]);
  await screen.findByText("Older synthetic message");
  expect(calls.fetchMessengerHistory).not.toHaveBeenCalled();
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

it("keeps text typed while an earlier message is being enqueued", async () => {
  let finish!: (id: string) => void;
  calls.queueText.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  render(
    <ConversationPane
      conversation={{
        id: "pending",
        platform: "messenger",
        title: "Synthetic",
        preview: "",
        updatedAt: 1,
        unread: 0,
        kind: "user",
        fixture: false,
      }}
      canSend
      onError={vi.fn()}
    />,
  );
  const send = screen.getByRole("button", { name: "Gửi" });
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  const input = screen.getByLabelText("Bản nháp riêng cho hội thoại");
  fireEvent.change(input, { target: { value: "Next message remains" } });
  finish("accepted");
  await waitFor(() => expect(send).toBeEnabled());
  expect(input).toHaveValue("Next message remains");
  expect(calls.queueText).toHaveBeenCalledWith(
    "pending",
    "Synthetic draft",
    expect.any(String),
  );
});
it("shows the provider sender name in a real group without interpreting markup", async () => {
  calls.messages.mockResolvedValueOnce([
    {
      id: "peer",
      body: "Synthetic",
      senderName: "<b>Peer name</b>",
      sourceTime: 1,
      selfSent: false,
      contentType: "text",
      fixture: false,
    },
  ]);
  render(
    <ConversationPane
      conversation={{
        id: "group",
        platform: "zalo",
        title: "Synthetic group",
        preview: "",
        updatedAt: 1,
        unread: 0,
        kind: "group",
        fixture: false,
      }}
      onError={vi.fn()}
    />,
  );
  expect(await screen.findByText("<b>Peer name</b>")).toBeInTheDocument();
  expect(document.querySelector("b")).toBeNull();
});
it("groups visual bubbles while reply and reaction still target individual messages", async () => {
  const rich = {
    contextAvailable: true,
    attachments: [],
    reactions: [],
    edited: false,
    recalled: false,
    replyTo: null,
    replyText: null,
  };
  const first = {
    id: "first",
    body: "First grouped text",
    senderKey: "peer-a",
    senderName: "Synthetic peer",
    sourceTime: 10000,
    selfSent: false,
    contentType: "text",
    fixture: false,
    rich,
  };
  calls.messages.mockResolvedValueOnce([
    first,
    { ...first, id: "second", body: "Second grouped text", sourceTime: 11000 },
    {
      ...first,
      id: "different",
      body: "Different identity",
      sourceTime: 12000,
      senderKey: "peer-b",
    },
  ]);
  render(
    <ConversationPane
      conversation={{
        id: "grouped",
        platform: "messenger",
        title: "Synthetic group",
        preview: "",
        updatedAt: 12000,
        unread: 0,
        kind: "group",
        fixture: false,
      }}
      canSend
      onError={vi.fn()}
    />,
  );
  await screen.findByText("First grouped text");
  expect(screen.getAllByText("Synthetic peer")).toHaveLength(2);
  expect(document.getElementById("message-first")).toHaveAttribute(
    "data-message-group-position",
    "first",
  );
  expect(document.getElementById("message-second")).toHaveAttribute(
    "data-message-group-position",
    "last",
  );
  expect(document.getElementById("message-different")).toHaveAttribute(
    "data-message-group-position",
    "single",
  );
  fireEvent.contextMenu(screen.getByText("First grouped text"));
  fireEvent.click(screen.getByRole("menuitem", { name: "Trả lời tin nhắn" }));
  const send = screen.getByRole("button", { name: "Gửi" });
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  await waitFor(() =>
    expect(richCalls.queue).toHaveBeenCalledWith(
      "grouped",
      "reply",
      "first",
      "Synthetic draft",
      undefined,
      expect.any(String),
    ),
  );
  fireEvent.contextMenu(screen.getByText("Second grouped text"));
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Thả ❤️" }));
  await waitFor(() =>
    expect(richCalls.queue).toHaveBeenCalledWith(
      "grouped",
      "reaction",
      "second",
      "❤️",
    ),
  );
});
