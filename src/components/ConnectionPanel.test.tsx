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
  fireEvent.click(
    screen.getByRole("button", { name: "Đăng nhập Zalo bằng QR" }),
  );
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
it("distinguishes an open socket and cached conversations from new ingested messages", () => {
  render(
    <ConnectionPanel
      connection={{
        ...idle,
        phase: "connected",
        hasSession: true,
        displayName: "Synthetic account",
        historyState: "partial",
      }}
      cachedConversations={1}
      onChange={vi.fn()}
      onError={vi.fn()}
    />,
  );
  expect(
    screen.getByText(/Hộp thư trên máy hiện có 1 hội thoại Zalo thật/),
  ).toBeInTheDocument();
  expect(screen.getByText(/Lượt lấy tin cũ bị giới hạn/)).toBeInTheDocument();
});
it("explains an empty provider response without claiming the account has no history", () => {
  render(
    <ConnectionPanel
      connection={{ ...idle, phase: "connected", historyState: "empty" }}
      onChange={vi.fn()}
      onError={vi.fn()}
    />,
  );
  expect(
    screen.getByText(/Zalo đã trả lời yêu cầu nhưng không trả về tin cũ/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/chưa có đồng bộ toàn bộ lịch sử/),
  ).toBeInTheDocument();
});
