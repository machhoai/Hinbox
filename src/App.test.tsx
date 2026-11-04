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
  fixture: vi.fn(),
  messages: vi.fn(),
  draft: vi.fn(),
  saveDraft: vi.fn(),
  diagnostics: vi.fn(),
}));
vi.mock("./api", () => ({ api: calls, errorText: () => "Lỗi thử nghiệm" }));
const conversation = {
  id: "fixture-one",
  platform: "messenger" as const,
  title: "An · mẫu",
  preview: "Nội dung mẫu",
  updatedAt: 1793667960000,
  unread: 0,
  kind: "user" as const,
  fixture: true,
};
const empty = {
  version: 1,
  schemaVersion: 1,
  conversations: [],
  storageMode: "sqlite_plaintext_dpapi_secrets",
  fixtureCount: 0,
};
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.removeItem("unified-inbox.pinned.v1");
  useUI.setState({ selected: null, filter: "all", query: "" });
  calls.snapshot.mockResolvedValue(empty);
  calls.fixture.mockResolvedValue({
    ...empty,
    conversations: [conversation],
    fixtureCount: 1,
  });
  calls.messages.mockResolvedValue([
    {
      id: "m1",
      body: "<script>Không thực thi</script>",
      sourceTime: 1793667960000,
      selfSent: false,
      contentType: "text",
      fixture: true,
    },
  ]);
  calls.draft.mockResolvedValue("");
  calls.saveDraft.mockResolvedValue(undefined);
});
afterEach(cleanup);
it("switches light/dark themes and remembers the preference after remount", async () => {
  const first = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Nền tối" }));
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  expect(localStorage.getItem("unified-inbox.theme.v1")).toBe("dark");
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
it("loads explicit fixtures, renders messages as text and saves a draft to the selected conversation", async () => {
  render(<App />);
  fireEvent.click(
    screen.getByRole("button", { name: /Khám phá với dữ liệu mẫu/ }),
  );
  fireEvent.click(await screen.findByRole("button", { name: /^An · mẫu/ }));
  expect(
    await screen.findByText("<script>Không thực thi</script>"),
  ).toBeInTheDocument();
  const input = await screen.findByLabelText("Bản nháp riêng cho hội thoại");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "Nháp riêng" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu nháp" }));
  await waitFor(() =>
    expect(calls.saveDraft).toHaveBeenCalledWith("fixture-one", "Nháp riêng"),
  );
  expect(screen.getByRole("button", { name: "Gửi" })).toBeDisabled();
});
it("shows platform cards and keeps diagnostics in a disclosure", async () => {
  calls.diagnostics.mockResolvedValue({
    version: 1,
    fixture: true,
    heartbeat: true,
    checkpoint: true,
    vaultLargeBlob: true,
    shutdown: true,
    providerConnected: false,
  });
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
  ]) {
    const card = screen.getByRole("article", { name: `Tài khoản ${name}` });
    expect(within(card).getByRole("heading", { name })).toBeInTheDocument();
    if (!["Zalo", "Messenger"].includes(name)) {
      expect(
        within(card).getByRole("button", { name: "Đang phát triển" }),
      ).toBeDisabled();
    }
  }
  fireEvent.click(
    screen.getByText("Kiểm tra hệ thống", { selector: "summary" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Chạy kiểm tra hệ thống" }),
  );
  expect(
    await screen.findByText(/Checkpoint đã lưu trước ACK/),
  ).toBeInTheDocument();
  expect(
    screen.queryByText(/Windows DPAPI|pnpm desktop|App chỉ lấy/),
  ).not.toBeInTheDocument();
});

it("keeps the visual preview isolated from native drafts and toggles conversation details", async () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Xem bản mẫu" }));
  const input = await screen.findByLabelText("Bản nháp riêng cho hội thoại");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "Nháp trong preview" } });
  fireEvent.click(screen.getByRole("button", { name: "Lưu nháp" }));
  await screen.findByText("Đã giữ nháp trong bản xem mẫu");
  expect(calls.saveDraft).not.toHaveBeenCalled();
  expect(calls.messages).not.toHaveBeenCalled();
  const toggle = screen.getByRole("button", {
    name: "Thông tin hội thoại",
  });
  if (toggle.getAttribute("aria-expanded") === "true") fireEvent.click(toggle);
  expect(
    screen.queryByRole("complementary", { name: "Thông tin hội thoại" }),
  ).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(
    screen.getAllByRole("complementary", { name: "Thông tin hội thoại" })
      .length,
  ).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Về dữ liệu ứng dụng" }));
  expect(
    screen.queryByLabelText("Bản nháp riêng cho hội thoại"),
  ).not.toBeInTheDocument();
});

it("persists pinning without invoking a provider or saving a draft", async () => {
  calls.snapshot.mockResolvedValue({
    ...empty,
    conversations: [conversation],
    fixtureCount: 1,
  });
  const first = render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Ghim hội thoại An · mẫu" }),
  );
  expect(
    screen.getByRole("button", { name: "Bỏ ghim hội thoại An · mẫu" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    JSON.parse(localStorage.getItem("unified-inbox.pinned.v1") ?? "[]"),
  ).toContain("fixture-one");
  first.unmount();
  render(<App />);
  expect(
    await screen.findByRole("button", { name: "Bỏ ghim hội thoại An · mẫu" }),
  ).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(
    screen.getByRole("button", { name: "Bỏ ghim hội thoại An · mẫu" }),
  );
  expect(
    JSON.parse(localStorage.getItem("unified-inbox.pinned.v1") ?? "[]"),
  ).not.toContain("fixture-one");
  expect(calls.saveDraft).not.toHaveBeenCalled();
});

it("keeps the correct sender when searching preview history", async () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Xem bản mẫu" }));
  await screen.findByText(/Bản thiết kế mới đã được thống nhất/);
  fireEvent.click(
    screen.getByRole("button", { name: "Tìm kiếm trong tin nhắn" }),
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Tìm trong lịch sử đã tải" }),
    { target: { value: "thống nhất" } },
  );
  const body = await screen.findByText(/Bản thiết kế mới đã được thống nhất/);
  expect(body.closest("[data-message-group-position]")).toHaveTextContent(
    "Hoàng An",
  );
  expect(body.closest("[data-message-group-position]")).not.toHaveTextContent(
    "Thảo Linh",
  );
});

it("filters inside the conversation list and combines platform with search", async () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Xem bản mẫu" }));
  const filters = screen.getByRole("group", { name: "Lọc theo nền tảng" });
  const list = screen.getByRole("region", { name: "Danh sách hội thoại" });
  const nav = screen.getByRole("navigation", { name: "Điều hướng chính" });
  expect(
    within(nav).queryByRole("button", { name: "Messenger" }),
  ).not.toBeInTheDocument();
  expect(
    within(nav).queryByRole("button", { name: "Zalo" }),
  ).not.toBeInTheDocument();
  fireEvent.click(within(filters).getByRole("button", { name: "Zalo" }));
  expect(within(filters).getByRole("button", { name: "Zalo" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    within(list).queryByText("Hoàng An", { exact: true }),
  ).not.toBeInTheDocument();
  expect(
    await screen.findByRole("heading", { name: "Minh Anh", level: 1 }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Tìm hội thoại" }), {
    target: { value: "Hoàng An" },
  });
  expect(
    await screen.findByRole("heading", { name: "Không có hội thoại phù hợp" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
  expect(
    within(filters).getByRole("button", { name: "Tất cả" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("textbox", { name: "Tìm hội thoại" })).toHaveValue(
    "",
  );
  expect(
    await within(list).findByText("Hoàng An", { exact: true }),
  ).toBeInTheDocument();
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
  const selected = await screen.findByRole("button", { name: /^An · mẫu/ });
  fireEvent.click(selected);
  fireEvent.click(screen.getByRole("button", { name: "Tải thêm hội thoại" }));
  expect(
    await screen.findByRole("button", { name: /^Hội thoại cũ hơn/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Hội thoại An · mẫu" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Tải thêm hội thoại" }),
  ).not.toBeInTheDocument();
});
