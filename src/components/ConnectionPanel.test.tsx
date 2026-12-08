import { useState } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Connection } from "../contracts";
import { ConnectionPanel } from "./ConnectionPanel";
const calls = vi.hoisted(() => ({
  connectZalo: vi.fn(),
  disconnectZalo: vi.fn(),
  syncZalo: vi.fn(),
  status: vi.fn(),
  start: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("../mobile-sync-api", () => ({ mobileSyncApi: calls }));
vi.mock("../api", () => ({
  api: calls,
  errorText: () => "Lỗi kết nối đã được lọc",
}));
const idle: Connection = {
  version: 2,
  platform: "zalo",
  phase: "idle",
  qr: null,
  displayName: null,
  received: 0,
  hasSession: false,
  errorCode: null,
  historyState: "idle",
};
beforeEach(() => {
  vi.resetAllMocks();
  calls.status.mockResolvedValue({
    phase: "idle",
    bytes: 0,
    processed: 0,
    preview: null,
  });
});
afterEach(cleanup);
it("shows a local QR only after explicit connect and clears it on cancellation", async () => {
  const qr = {
    ...idle,
    phase: "qr" as const,
    qr: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
  };
  calls.connectZalo.mockResolvedValue(qr);
  calls.disconnectZalo.mockResolvedValue({ ...idle, phase: "disconnected" });
  function Example() {
    const [state, setState] = useState<Connection>(idle);
    return (
      <ConnectionPanel
        connection={state}
        onChange={setState}
        onError={vi.fn()}
      />
    );
  }
  render(<Example />);
  expect(calls.connectZalo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
  const dialog = await screen.findByRole("dialog", { name: "Đăng nhập Zalo" });
  expect(
    within(dialog).getByRole("img", { name: "Mã QR đăng nhập Zalo" }),
  ).toHaveAttribute("src", qr.qr);
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Hủy đăng nhập" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("img", { name: "Mã QR đăng nhập Zalo" }),
    ).not.toBeInTheDocument(),
  );
  expect(calls.disconnectZalo).toHaveBeenCalledOnce();
});
it("shows account actions and sends an explicit sync request", async () => {
  calls.start.mockResolvedValue({
    phase: "waiting_phone",
    bytes: 0,
    processed: 0,
    preview: null,
  });
  const onChange = vi.fn();
  render(
    <ConnectionPanel
      connection={{
        ...idle,
        phase: "connected",
        hasSession: true,
        displayName: "Synthetic account",
        historyState: "partial",
      }}
      onChange={onChange}
      onError={vi.fn()}
    />,
  );
  expect(screen.getByText("Synthetic account")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Ngắt kết nối" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Đồng bộ tin nhắn" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Đồng bộ tin nhắn Zalo",
  });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Đồng bộ tin nhắn" }),
  );
  await waitFor(() => expect(calls.start).toHaveBeenCalledOnce());
  expect(
    await within(dialog).findByRole("button", { name: "Hủy đồng bộ" }),
  ).toBeEnabled();
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(calls.cancel).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" }));
  await waitFor(() => expect(calls.disconnectZalo).toHaveBeenCalledWith(true));
  expect(
    screen.queryByText(/DPAPI|pnpm desktop|Socket|App chỉ lấy/),
  ).not.toBeInTheDocument();
});
it("keeps only the phone sync flow instead of the listener catch-up action", async () => {
  render(
    <ConnectionPanel
      connection={{
        ...idle,
        phase: "connected",
        hasSession: true,
        historyState: "loading",
      }}
      onChange={vi.fn()}
      onError={vi.fn()}
    />,
  );
  expect(
    screen.getAllByRole("button", { name: "Đồng bộ tin nhắn" }),
  ).toHaveLength(1);
  expect(calls.syncZalo).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("button", { name: "Đồng bộ từ điện thoại" }),
  ).not.toBeInTheDocument();
});
