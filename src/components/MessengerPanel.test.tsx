import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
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
  const input = screen.getByLabelText("Mã PIN Messenger");
  const button = screen.getByRole("button", { name: "Khôi phục tin nhắn" });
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
    await screen.findByText("Đã gửi yêu cầu khôi phục tin nhắn."),
  ).toBeInTheDocument();
});
it("connects only on click and logs out with the forget flag", async () => {
  const onChange = vi.fn();
  const view = render(
    <MessengerPanel connection={null} onChange={onChange} onError={vi.fn()} />,
  );
  expect(calls.connectMessenger).not.toHaveBeenCalled();
  calls.connectMessenger.mockResolvedValue(connected);
  fireEvent.click(screen.getByRole("button", { name: "Kết nối" }));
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
