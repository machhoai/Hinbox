import {
  act,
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
  setConversationMute: vi.fn(),
  wallpaper: vi.fn(),
  removeGroupWallpaper: vi.fn(),
  messengerTheme: vi.fn(),
}));
vi.mock("./api", () => ({ api: calls, errorText: () => "Lỗi thử nghiệm" }));
vi.mock("./conversation-wallpaper", () => ({
  useConversationWallpaper: calls.wallpaper,
  removeGroupWallpaper: calls.removeGroupWallpaper,
}));
vi.mock("./messenger-theme", () => ({ useMessengerTheme: calls.messengerTheme }));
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
const scrollIntoView = HTMLElement.prototype.scrollIntoView;
beforeEach(() => {
  vi.resetAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  localStorage.removeItem("unified-inbox.pinned.v1");
  localStorage.removeItem("unified-inbox.groups.v1");
  useUI.setState({ selected: null, filter: "all", query: "" });
  calls.snapshot.mockResolvedValue(empty);
  calls.wallpaper.mockReturnValue({ image: null, available: false, busy: false, error: "", change: vi.fn() });
  calls.removeGroupWallpaper.mockResolvedValue(undefined);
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
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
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

it("totals unread messages in every group, including members outside the inbox page", async () => {
  const older = { ...conversation, id: "older-thread", title: "Hội thoại cũ", unread: 5 };
  localStorage.setItem("unified-inbox.groups.v1", JSON.stringify([
    { id: "group-work", name: "Công việc", icon: "work", conversations: [conversation.id, older.id] },
    { id: "group-family", name: "Gia đình", icon: "home", conversations: [older.id] },
  ]));
  calls.snapshot.mockResolvedValue({
    ...empty,
    conversations: [{ ...conversation, unread: 2 }, older],
    supplementalConversationIds: [older.id],
  });
  render(<App />);

  const work = screen.getByRole("button", { name: "Công việc" });
  const family = screen.getByRole("button", { name: "Gia đình" });
  await waitFor(() => expect(work).toHaveAccessibleDescription("7 tin nhắn chưa đọc"));
  expect(family).toHaveAccessibleDescription("5 tin nhắn chưa đọc");
  expect(calls.snapshot).toHaveBeenCalledWith(1, [conversation.id, older.id]);
  expect(screen.queryByRole("radio", { name: /^Hội thoại cũ/ })).not.toBeInTheDocument();

  fireEvent.click(family);
  expect(await screen.findByRole("radio", { name: /^Hội thoại cũ/ })).toBeInTheDocument();
  act(() => { window.dispatchEvent(new CustomEvent("inbox-read", { detail: older.id })); });
  expect(work).toHaveAccessibleDescription("2 tin nhắn chưa đọc");
  expect(family).not.toHaveAttribute("aria-description");
});

it("prevents duplicate group names while creating or editing a group", async () => {
  localStorage.setItem("unified-inbox.groups.v1", JSON.stringify([
    { id: "group-work", name: "Công việc", icon: "work", conversations: [] },
    { id: "group-family", name: "Gia đình", icon: "home", conversations: [] },
  ]));
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Tạo nhóm" }));
  const create = await screen.findByRole("dialog", { name: "Tạo nhóm hội thoại" });
  const newName = within(create).getByRole("textbox", { name: "Tên nhóm" });
  fireEvent.input(newName, { target: { value: "  CÔNG   VIỆC  " } });
  expect(newName).toHaveAccessibleDescription("Tên nhóm này đã được sử dụng.");
  expect(within(create).getByRole("button", { name: "Tạo nhóm" })).toBeDisabled();
  fireEvent.submit(newName.closest("form")!);
  expect(create).toBeInTheDocument();
  fireEvent.click(within(create).getByRole("button", { name: "Hủy" }));

  fireEvent.doubleClick(screen.getByRole("button", { name: "Gia đình" }));
  const edit = await screen.findByRole("dialog", { name: "Chỉnh sửa nhóm" });
  const editName = within(edit).getByRole("textbox", { name: "Tên nhóm" });
  const save = within(edit).getByRole("button", { name: "Lưu thay đổi" });
  expect(save).toBeEnabled();
  fireEvent.input(editName, { target: { value: "Công việc" } });
  expect(save).toBeDisabled();
  fireEvent.input(editName, { target: { value: "Người thân" } });
  expect(save).toBeEnabled();
  fireEvent.click(save);
  await waitFor(() => expect(screen.getByRole("button", { name: "Người thân" })).toBeInTheDocument());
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

it("prioritizes the conversation, then the open group's wallpaper, then the common wallpaper", async () => {
  const custom = "data:image/jpeg;base64,custom";
  const workWallpaper = "data:image/jpeg;base64,work";
  const themed = { ...conversation, id: "themed", title: "Bình" };
  localStorage.setItem("unified-inbox.groups.v1", JSON.stringify([
    { id: "group-work", name: "Công việc", icon: "work", conversations: [conversation.id, themed.id] },
    { id: "group-home", name: "Gia đình", icon: "home", conversations: [] },
  ]));
  vi.stubGlobal("Image", function () {
    return Object.assign(document.createElement("img"), {
      decode: () => Promise.resolve(),
    });
  });
  calls.wallpaper.mockImplementation((id) => ({
    image: id === "group-work" ? workWallpaper : id === undefined ? custom : null,
    available: id !== null,
    loading: false,
    busy: false,
    error: "",
    change: vi.fn(),
  }));
  calls.messengerTheme.mockImplementation((id) => id === themed.id
    ? { wallpaper: { light: { gradient: "linear-gradient(#112233, #334455)" }, dark: { gradient: "linear-gradient(#112233, #334455)" } } }
    : null);
  calls.snapshot.mockResolvedValue({ ...empty, conversations: [conversation, themed] });
  const { container } = render(<App />);
  const background = container.querySelector(".conversation-background")!;
  await waitFor(() => expect(background.querySelector("img")).toHaveAttribute("src", custom));
  expect(background.querySelector(".conversation-background-layer")).toHaveAttribute("data-custom-wallpaper");

  const work = screen.getByRole("button", { name: "Công việc" });
  fireEvent.click(work);
  await waitFor(() => expect(background.querySelector("img")).toHaveAttribute("src", workWallpaper));

  fireEvent.contextMenu(work);
  const edit = await screen.findByRole("dialog", { name: "Chỉnh sửa nhóm" });
  fireEvent.click(within(edit).getByRole("button", { name: "Ảnh nền nhóm" }));
  const editor = await screen.findByRole("dialog", { name: "Ảnh nền nhóm" });
  expect(within(editor).getByRole("img", { name: "Xem trước ảnh nền nhóm" })).toHaveAttribute("src", workWallpaper);
  fireEvent.click(within(editor).getByRole("button", { name: "Xong" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Chỉnh sửa nhóm" })).getByRole("button", { name: "Hủy" }));
  // Closing the group dialog returns focus and releases its modal inert state.
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  fireEvent.click(await screen.findByRole("radio", { name: /^Bình/ }));
  await waitFor(() => expect(background.querySelector(".conversation-background-layer")).not.toHaveAttribute("data-custom-wallpaper"));
  expect(background.querySelector("img")).toBeNull();
  expect(background.querySelector<HTMLElement>(".conversation-background-layer")?.style.backgroundImage).toContain("linear-gradient");

  fireEvent.click(screen.getByRole("button", { name: "Gia đình" }));
  await waitFor(() => expect(background.querySelector("img")).toHaveAttribute("src", custom));

  fireEvent.click(screen.getByRole("button", { name: "Hệ thống" }));
  expect(screen.getByRole("img", { name: "Xem trước ảnh nền hội thoại" })).toHaveAttribute("src", custom);
  await waitFor(() => expect(background).not.toHaveAttribute("data-wallpaper-visible"));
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

it.each([
  ["zalo", ["Trong 1 giờ", "Trong 4 giờ", "Đến 8:00 sáng"], "Đến 8:00 sáng", "morning"],
  ["messenger", ["Trong 15 phút", "Trong 1 giờ", "Trong 8 giờ", "Trong 24 giờ"], "Trong 24 giờ", "hours24"],
] as const)(
  "shows the %s mute durations and routes the selection from the conversation menu",
  async (platform, labels, label, choice) => {
    calls.snapshot.mockResolvedValue({
      ...empty,
      conversations: [{ ...conversation, platform }],
    });
    calls.setConversationMute.mockResolvedValue({
      expiresAt: Date.now() + 3600000,
      syncState: "queued",
    });
    render(<App />);
    const trigger = await screen.findByRole("button", { name: "Thao tác hội thoại An" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "Đánh dấu sao", hidden: true })).toHaveFocus(),
    );
    const submenu = screen.getByRole("menuitem", { name: "Tắt thông báo", hidden: true });
    submenu.focus();
    fireEvent.keyDown(submenu, { key: "ArrowRight" });
    const option = await screen.findByRole("menuitem", { name: label, hidden: true });
    const choices = within(option.closest('[role="menu"]') as HTMLElement);
    expect(choices.getAllByRole("menuitem", { hidden: true }).map(item => item.textContent))
      .toEqual([...labels, "Đến khi tôi thay đổi"]);
    fireEvent.click(option);
    await waitFor(() =>
      expect(calls.setConversationMute).toHaveBeenCalledWith(conversation.id, choice),
    );
  },
);

it("offers a direct unmute action in place of the mute submenu", async () => {
  calls.snapshot.mockResolvedValue({
    ...empty,
    conversations: [{
      ...conversation,
      notificationMute: { expiresAt: -1, syncState: "synced" },
    }],
  });
  calls.setConversationMute.mockResolvedValue({ expiresAt: 0, syncState: "queued" });
  render(<App />);
  const trigger = await screen.findByRole("button", { name: "Thao tác hội thoại An" });
  fireEvent.click(trigger);
  const unmute = screen.getByRole("menuitem", { name: "Bật thông báo", hidden: true });
  expect(unmute).not.toHaveAttribute("aria-haspopup");
  expect(screen.queryByRole("menuitem", { name: "Tắt thông báo", hidden: true }))
    .not.toBeInTheDocument();
  fireEvent.click(unmute);
  await waitFor(() => expect(calls.setConversationMute).toHaveBeenCalledWith(conversation.id, "unmute"));
});

it("shows the mute icon in both conversation titles until the mute expires", async () => {
  vi.useFakeTimers();
  try {
    calls.snapshot.mockResolvedValue({
      ...empty,
      conversations: [{
        ...conversation,
        notificationMute: { expiresAt: Date.now() + 5000, syncState: "synced" },
      }],
    });
    await act(async () => { render(<App />); });
    const row = screen.getByRole("radio", { name: /^An/ });
    const pane = screen.getByRole("region", { name: "Hội thoại An" });
    const status = { name: "Đã tắt thông báo" };
    expect(within(row).getByRole("img", status).querySelector('[data-icon="notifications-off"]'))
      .toBeInTheDocument();
    expect(within(pane).getByRole("heading", { name: "An", level: 1 }).nextElementSibling)
      .toBe(within(pane).getByRole("img", status));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.queryByRole("img", status)).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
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
