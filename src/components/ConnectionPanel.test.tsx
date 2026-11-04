import { useState } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Connection } from "../contracts";
import { ConnectionPanel } from "./ConnectionPanel";
const calls = vi.hoisted(() => ({
  connectZalo: vi.fn(),
  disconnectZalo: vi.fn(),
  syncZalo: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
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
beforeEach(() => vi.resetAllMocks());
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
  fireEvent.click(screen.getByRole("button", { name: "Kết nối" }));
  expect(
    await screen.findByRole("img", { name: "Mã QR đăng nhập Zalo" }),
  ).toHaveAttribute("src", qr.qr);
  fireEvent.click(screen.getByRole("button", { name: "Hủy đăng nhập" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("img", { name: "Mã QR đăng nhập Zalo" }),
    ).not.toBeInTheDocument(),
  );
  expect(calls.disconnectZalo).toHaveBeenCalledOnce();
});
it("shows account actions and sends an explicit sync request", async () => {
  calls.syncZalo.mockResolvedValue(undefined);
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
  await waitFor(() => expect(calls.syncZalo).toHaveBeenCalledOnce());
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
it("prevents repeated sync while history is loading and reports failures", async () => {
  const onError = vi.fn();
  const view = render(
    <ConnectionPanel
      connection={{ ...idle, phase: "connected", historyState: "loading" }}
      onChange={vi.fn()}
      onError={onError}
    />,
  );
  expect(screen.getByRole("button", { name: "Đang đồng bộ…" })).toBeDisabled();
  view.rerender(
    <ConnectionPanel
      connection={{ ...idle, phase: "connected", historyState: "ready" }}
      onChange={vi.fn()}
      onError={onError}
    />,
  );
  calls.syncZalo.mockRejectedValue(new Error("fail"));
  fireEvent.click(screen.getByRole("button", { name: "Đồng bộ tin nhắn" }));
  await waitFor(() =>
    expect(onError).toHaveBeenCalledWith("Lỗi kết nối đã được lọc"),
  );
  expect(
    screen.getByRole("button", { name: "Đồng bộ tin nhắn" }),
  ).toBeEnabled();
});
