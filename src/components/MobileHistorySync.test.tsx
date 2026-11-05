import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MobileHistorySync } from "./MobileHistorySync";
const calls = vi.hoisted(() => ({
  status: vi.fn(),
  start: vi.fn(),
  resume: vi.fn(),
  cancel: vi.fn(),
  apply: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => true,
  invoke: vi.fn(),
}));
vi.mock("../mobile-sync-api", () => ({ mobileSyncApi: calls }));
vi.mock("../api", () => ({ errorText: () => "Lỗi đồng bộ" }));
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);
it("shows request dispatch separately and does not ask for phone confirmation before dispatch succeeds", async () => {
  calls.status.mockResolvedValue({
    phase: "requesting_phone",
    bytes: 0,
    processed: 0,
    preview: null,
  });
  render(<MobileHistorySync enabled />);
  expect(
    await screen.findByText("Đang gửi yêu cầu đồng bộ đến điện thoại…"),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("Mở Zalo trên điện thoại và xác nhận đồng bộ tin nhắn."),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Đang đồng bộ…" })).toBeDisabled();
});
it("explains a failed preparation without claiming a phone request was sent", async () => {
  calls.status.mockResolvedValue({
    phase: "failed",
    errorCode: "sync_prepare_failed",
    bytes: 0,
    processed: 0,
    preview: null,
  });
  render(<MobileHistorySync enabled />);
  expect(
    await screen.findByText(
      "Chưa gửi được yêu cầu đồng bộ. Kiểm tra kết nối Zalo rồi thử lại.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Đồng bộ tin nhắn" }),
  ).toBeEnabled();
});
it("shows one sync action and hides technical counters and manual import actions", async () => {
  calls.status.mockResolvedValue({
    phase: "preview",
    bytes: 100,
    processed: 0,
    preview: {
      matchedConversations: 3,
      eligible: 0,
      duplicates: 3754,
      excluded: 1,
      createsConversations: false,
      archiveMessages: 120367,
      archiveThreads: 393,
    },
  });
  calls.start.mockResolvedValue({
    phase: "waiting_phone",
    bytes: 0,
    processed: 0,
    preview: null,
  });
  render(<MobileHistorySync enabled />);
  await waitFor(() => expect(calls.status).toHaveBeenCalled());
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(
    screen.queryByText(/3.754|120.367|đã khớp|kho chỉ đọc/),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Đồng bộ tin nhắn" }));
  await waitFor(() => expect(calls.start).toHaveBeenCalledOnce());
  expect(
    await screen.findByText(
      "Mở Zalo trên điện thoại và xác nhận đồng bộ tin nhắn.",
    ),
  ).toBeInTheDocument();
  expect(calls.apply).not.toHaveBeenCalled();
  expect(calls.resume).not.toHaveBeenCalled();
});
it("prevents repeated requests while waiting on the phone and supports cancellation", async () => {
  calls.status.mockResolvedValue({
    phase: "waiting_phone",
    bytes: 0,
    processed: 0,
    preview: null,
  });
  calls.cancel.mockResolvedValue(undefined);
  render(<MobileHistorySync enabled />);
  expect(
    await screen.findByRole("button", { name: "Đang đồng bộ…" }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Hủy đồng bộ" }));
  await waitFor(() => expect(calls.cancel).toHaveBeenCalledOnce());
  expect(calls.start).not.toHaveBeenCalled();
});
it("shows actionable disk-full feedback without technical metadata", async () => {
  calls.status.mockResolvedValue({
    phase: "failed",
    bytes: 0,
    processed: 100,
    errorCode: "disk_full",
    preview: null,
  });
  render(<MobileHistorySync enabled />);
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("Ổ đĩa đã đầy"),
  );
  expect(screen.getAllByRole("button")).toHaveLength(1);
});
it("does not claim complete restoration when some content remains unavailable", async () => {
  calls.status.mockResolvedValue({
    phase: "complete",
    bytes: 100,
    processed: 100,
    preview: { archiveMessages: 100, excluded: 0 },
  });
  render(<MobileHistorySync enabled />);
  expect(
    await screen.findByText("Chưa đồng bộ đầy đủ tin nhắn từ điện thoại."),
  ).toBeInTheDocument();
});
it("reports the restored inbox without treating a skipped recalled message as a transfer failure", async () => {
  calls.status.mockResolvedValue({
    phase: "complete",
    bytes: 100,
    processed: 100,
    preview: { createsConversations: true, archiveMessages: 0, excluded: 1 },
  });
  render(<MobileHistorySync enabled />);
  expect(
    await screen.findByText("Đã cập nhật lịch sử tin nhắn."),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Chưa đồng bộ đầy đủ/)).not.toBeInTheDocument();
});
it("explains an interrupted download while keeping technical counters hidden", async () => {
  calls.status.mockResolvedValue({
    phase: "failed",
    bytes: 0,
    processed: 0,
    errorCode: "download_failed",
    preview: null,
  });
  render(<MobileHistorySync enabled />);
  expect(
    await screen.findByText(
      "Tải lịch sử bị gián đoạn. Kiểm tra kết nối mạng rồi đồng bộ lại.",
    ),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("button")).toHaveLength(1);
});
