import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { useUI } from "./store";
const calls = vi.hoisted(() => ({
  snapshot: vi.fn(),
  messages: vi.fn(),
  draft: vi.fn(),
  mentionDraft: async (id: string) => ({ body: await calls.draft(id), mentions: [] }),
  saveDraft: vi.fn(),
}));
vi.mock("./api", () => ({ api: calls, errorText: () => "Lỗi thử nghiệm" }));
const conversation = {
  id: "conversation-one",
  platform: "messenger" as const,
  title: "An",
  preview: "Tin nhắn",
  updatedAt: 1793667960000,
  unread: 0,
  kind: "user" as const,
  fixture: false,
};
const empty = {
  version: 1,
  schemaVersion: 10,
  conversations: [],
  storageMode: "sqlite_plaintext_dpapi_secrets",
  fixtureCount: 0,
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  localStorage.removeItem("unified-inbox.pinned.v1");
  useUI.setState({ selected: null, filter: "all", query: "" });
  calls.snapshot.mockResolvedValue(empty);
  calls.messages.mockResolvedValue([
    {
      id: "m1",
      body: "<script>Không thực thi</script>",
      sourceTime: 1793667960000,
      selfSent: false,
      contentType: "text",
      senderName: "An",
      senderKey: "sender-one",
      fixture: false,
    },
  ]);
  calls.draft.mockResolvedValue("");
  calls.saveDraft.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("remembers theme preference after remount", () => {
  const first = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Nền tối" }));
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  first.unmount();
  render(<App />);
  expect(screen.getByRole("button", { name: "Nền tối" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "Nền sáng" }));
  expect(document.documentElement).toHaveAttribute("data-theme", "light");
  fireEvent.click(screen.getByRole("button", { name: "Theo hệ thống" }));
  expect(localStorage.getItem("unified-inbox.theme.v1")).toBe("system");
});
it("has no demo entry points and sends an empty inbox to account settings", () => {
  render(<App />);
  expect(screen.queryByRole("button", { name: /mẫu/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/Nội dung minh họa/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập tài khoản" }));
  expect(
    screen.getByRole("heading", { name: "Kết nối tài khoản" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Chạy kiểm tra hệ thống" }),
  ).not.toBeInTheDocument();
});
it("ignores any stale fixture conversations returned by the backend", async () => {
  calls.snapshot.mockResolvedValue({
    ...empty,
    conversations: [
      conversation,
      {
        ...conversation,
        id: "fixture-old",
        title: "Demo conversation",
        fixture: true,
      },
    ],
  });
  render(<App />);
  await screen.findByRole("radio", { name: /^An/ });
  expect(screen.queryByText("Demo conversation")).not.toBeInTheDocument();
});
it("renders actual messages safely and saves drafts in their conversation", async () => {
  calls.snapshot.mockResolvedValue({ ...empty, conversations: [conversation] });
  render(<App />);
  expect(
    await screen.findByText("<script>Không thực thi</script>"),
  ).toBeInTheDocument();
  const input = await screen.findByLabelText("Bản nháp riêng cho hội thoại");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "Nháp riêng" } });
  expect(screen.queryByRole("button", { name: "Lưu nháp" })).not.toBeInTheDocument();
  await waitFor(() =>
    expect(calls.saveDraft).toHaveBeenCalledWith(
      "conversation-one",
      "Nháp riêng",
    ),
  );
  expect(screen.getByRole("button", { name: "Gửi" })).toBeDisabled();
});
it("shows platform account settings", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Hệ thống" }));
  for (const name of [
    "Zalo",
    "Messenger",
    "Gmail",
    "WeChat",
    "Instagram",
    "WhatsApp",
    "Threads",
  ])
    expect(
      within(
        screen.getByRole("article", { name: "Tài khoản " + name }),
      ).getByRole("heading", { name }),
    ).toBeInTheDocument();
});
it("persists real conversation pinning without saving a draft", async () => {
  calls.snapshot.mockResolvedValue({ ...empty, conversations: [conversation] });
  localStorage.setItem(
    "unified-inbox.pinned.v1",
    JSON.stringify(["preview-design", "fixture-old"]),
  );
  const first = render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Ghim hội thoại An" }),
  );
  expect(
    JSON.parse(localStorage.getItem("unified-inbox.pinned.v1") ?? "[]"),
  ).toEqual(["conversation-one"]);
  first.unmount();
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Bỏ ghim hội thoại An" }),
  );
  expect(
    JSON.parse(localStorage.getItem("unified-inbox.pinned.v1") ?? "[]"),
  ).toEqual([]);
  expect(calls.saveDraft).not.toHaveBeenCalled();
});
it("combines platform filters with conversation search", async () => {
  calls.snapshot.mockResolvedValue({
    ...empty,
    conversations: [
      conversation,
      { ...conversation, id: "zalo-chat", platform: "zalo", title: "Bình" },
    ],
  });
  render(<App />);
  await screen.findByRole("radio", { name: /^An/ });
  const filters = screen.getByRole("group", { name: "Lọc theo nền tảng" });
  fireEvent.click(within(filters).getByRole("button", { name: "Zalo" }));
  expect(
    await screen.findByRole("heading", { name: "Bình", level: 1 }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Tìm hội thoại" }), {
    target: { value: "An" },
  });
  expect(
    await screen.findByRole("heading", { name: "Không có hội thoại phù hợp" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
  expect(screen.getByRole("textbox", { name: "Tìm hội thoại" })).toHaveValue("");
  expect(
    within(filters).getByRole("button", { name: "Tất cả" }),
  ).toHaveAttribute("aria-pressed", "true");
});
it("includes remotely marked conversations in the unread filter without opening another chat", async () => {
  calls.snapshot.mockResolvedValue({
    ...empty,
    conversations: [
      conversation,
      { ...conversation, id: "zalo-marked", platform: "zalo", title: "Bình", markedUnread: true },
    ],
  });
  render(<App />);
  await screen.findByRole("heading", { name: "An", level: 1 });
  const options = screen.getByRole("button", { name: "Tùy chọn hộp thư" });
  options.focus();
  fireEvent.keyDown(options, { key: "ArrowDown" });
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Chỉ hiện chưa đọc", hidden: true }));
  const marked = await screen.findByRole("radio", { name: /^Bình/ });
  expect(within(marked).getByRole("img", { name: "Đánh dấu chưa đọc" })).toBeInTheDocument();
  expect(screen.queryByRole("radio", { name: /^An/ })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "An", level: 1 })).toBeInTheDocument();
});

it("loads conversations beyond the first page and keeps the selected conversation", async () => {
  const next = { updatedAt: 100, id: "cursor" };
  const older = {
    ...conversation,
    id: "older-thread",
    title: "Hội thoại cũ hơn",
    updatedAt: 1,
  };
  calls.snapshot.mockImplementation((pages = 1) =>
    Promise.resolve({
      ...empty,
      conversations: pages > 1 ? [conversation, older] : [conversation],
      conversationNext: pages > 1 ? null : next,
    }),
  );
  render(<App />);
  const selected = await screen.findByRole("radio", { name: /^An/ });
  fireEvent.click(selected);
  fireEvent.click(screen.getByRole("button", { name: "Tải thêm hội thoại" }));
  expect(
    await screen.findByRole("radio", { name: /^Hội thoại cũ hơn/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Hội thoại An" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Tải thêm hội thoại" }),
  ).not.toBeInTheDocument();
});
it("automatically loads older conversations when the sidebar reaches its end", async () => {
  const older = {
    ...conversation,
    id: "older-auto",
    title: "Older automatically",
    updatedAt: 1,
  };
  calls.snapshot.mockImplementation((pages = 1) =>
    Promise.resolve({
      ...empty,
      conversations: pages > 1 ? [conversation, older] : [conversation],
      conversationNext: pages > 1 ? null : { updatedAt: 100, id: "cursor" },
    }),
  );
  const view = render(<App />);
  await screen.findByRole("radio", { name: /^An/ });
  fireEvent.scroll(view.container.querySelector("[data-inbox-scroll]")!);
  expect(
    await screen.findByRole("radio", { name: /^Older automatically/ }),
  ).toBeInTheDocument();
});
it("searches beyond the initially loaded page without a manual load action", async () => {
  const older = {
    ...conversation,
    id: "older-search",
    title: "Needle older contact",
    updatedAt: 1,
  };
  calls.snapshot.mockImplementation((pages = 1) =>
    Promise.resolve({
      ...empty,
      conversations: pages > 1 ? [conversation, older] : [conversation],
      conversationNext: pages > 1 ? null : { updatedAt: 100, id: "cursor" },
    }),
  );
  render(<App />);
  await screen.findByRole("radio", { name: /^An/ });
  fireEvent.change(screen.getByRole("textbox", { name: "Tìm hội thoại" }), {
    target: { value: "Needle" },
  });
  expect(
    await screen.findByRole("radio", { name: /^Needle older contact/ }),
  ).toBeInTheDocument();
  expect(calls.snapshot).toHaveBeenCalledWith(2);
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});
