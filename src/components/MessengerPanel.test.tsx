import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MessengerPanel } from "./MessengerPanel";
import type { Connection } from "../contracts";
const calls = vi.hoisted(() => ({
  connectMessenger: vi.fn(),
  disconnectMessenger: vi.fn(),
  restoreMessengerHistory: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("../api", () => ({ api: calls, errorText: () => "Không thể kết nối" }));
const connected: Connection = {
  version: 2,
  platform: "messenger",
  phase: "connected",
  qr: null,
  displayName: "Messenger account",
  received: 0,
  hasSession: true,
  errorCode: null,
  historyState: "idle",
};
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);
it("shows provider recovery outcomes separately from paging and never treats dispatch as PIN success", async () => {
  calls.restoreMessengerHistory.mockResolvedValue(undefined);
  const props = { onChange: vi.fn(), onError: vi.fn() };
  const view = render(<MessengerPanel {...props} connection={connected} />);
  expect(screen.queryByLabelText("Mã PIN Messenger")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Khôi phục tin nhắn" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Khôi phục tin nhắn Messenger",
  });
  fireEvent.change(within(dialog).getByLabelText("Mã PIN Messenger"), {
    target: { value: "123456" },
  });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Khôi phục tin nhắn" }),
  );
  expect(
    await screen.findByText(/Đang chờ Messenger xác nhận/),
  ).toBeInTheDocument();
  view.rerender(
    <MessengerPanel
      {...props}
      connection={{
        ...connected,
        historyState: "ready",
        historyRestoreState: "failed",
      }}
    />,
  );
  expect(screen.getByText(/Chưa khôi phục được lịch sử/)).toBeInTheDocument();
  expect(
    screen.queryByText(/Đã khôi phục khóa lịch sử/),
  ).not.toBeInTheDocument();
  view.rerender(
    <MessengerPanel
      {...props}
      connection={{ ...connected, historyRestoreState: "loading" }}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Đang khôi phục…" }),
  ).toBeDisabled();
  view.rerender(
    <MessengerPanel
      {...props}
      connection={{ ...connected, historyRestoreState: "ready" }}
    />,
  );
  expect(screen.getByText(/Đã khôi phục khóa lịch sử/)).toBeInTheDocument();
});
it("distinguishes saved-session reconnect from interactive default-browser login", () => {
  const view = render(
    <MessengerPanel
      connection={{ ...connected, phase: "connecting" }}
      onChange={vi.fn()}
      onError={vi.fn()}
    />,
  );
  expect(screen.getByText("Đang kết nối lại…")).toBeInTheDocument();
  view.rerender(
    <MessengerPanel
      connection={{ ...connected, phase: "connecting", hasSession: false }}
      onChange={vi.fn()}
      onError={vi.fn()}
    />,
  );
  expect(screen.getByText(/trình duyệt mặc định vừa mở/)).toBeInTheDocument();
  view.rerender(
    <MessengerPanel
      connection={{ ...connected, phase: "auth_required", hasSession: false }}
      onChange={vi.fn()}
      onError={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeEnabled();
  expect(
    screen.getByText("Vui lòng đăng nhập Messenger để kết nối"),
  ).toBeInTheDocument();
  expect(calls.connectMessenger).not.toHaveBeenCalled();
});
it("validates the PIN and clears it after an explicit restore request", async () => {
  calls.restoreMessengerHistory.mockResolvedValue(undefined);
  render(
    <MessengerPanel
      connection={connected}
      onChange={vi.fn()}
      onError={vi.fn()}
    />,
  );
  expect(screen.getByText("Messenger account")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Khôi phục tin nhắn" }));
  let dialog = await screen.findByRole("dialog", {
    name: "Khôi phục tin nhắn Messenger",
  });
  fireEvent.change(within(dialog).getByLabelText("Mã PIN Messenger"), {
    target: { value: "123456" },
  });
  const closeButton = within(dialog).getByRole("button", { name: "Đóng" });
  expect(closeButton).toHaveAttribute("data-glass-host");
  fireEvent.click(closeButton);
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(calls.restoreMessengerHistory).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Khôi phục tin nhắn" }));
  dialog = await screen.findByRole("dialog", {
    name: "Khôi phục tin nhắn Messenger",
  });
  const input = within(dialog).getByLabelText("Mã PIN Messenger");
  const button = within(dialog).getByRole("button", {
    name: "Khôi phục tin nhắn",
  });
  expect(input).toHaveValue("");
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: "12345" } });
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: "123456" } });
  fireEvent.click(button);
  await waitFor(() =>
    expect(calls.restoreMessengerHistory).toHaveBeenCalledWith("123456"),
  );
  expect(input).toHaveValue("");
  expect(
    await screen.findByText(
      /Đã gửi yêu cầu khôi phục.*Đang chờ Messenger xác nhận/,
    ),
  ).toBeInTheDocument();
});
it("connects only on click and logs out with the forget flag", async () => {
  const onChange = vi.fn();
  const view = render(
    <MessengerPanel connection={null} onChange={onChange} onError={vi.fn()} />,
  );
  expect(calls.connectMessenger).not.toHaveBeenCalled();
  calls.connectMessenger.mockResolvedValue(connected);
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(connected));
  view.rerender(
    <MessengerPanel
      connection={connected}
      onChange={onChange}
      onError={vi.fn()}
    />,
  );
  calls.disconnectMessenger.mockResolvedValue({
    ...connected,
    phase: "disconnected",
    hasSession: false,
  });
  fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" }));
  await waitFor(() =>
    expect(calls.disconnectMessenger).toHaveBeenCalledWith(true),
  );
});
