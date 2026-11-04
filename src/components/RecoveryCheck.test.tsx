import {
  render,
  screen,
  fireEvent,
  act,
  cleanup,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RecoveryCheck } from "./RecoveryCheck";
import type { Connection } from "../contracts";
const calls = vi.hoisted(() => ({
  testRecovery: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../api", () => ({ api: calls, errorText: () => "Lỗi thử nghiệm" }));
const connection = {
  version: 2,
  platform: "messenger",
  phase: "connected",
  qr: null,
  displayName: null,
  received: 0,
  hasSession: true,
  errorCode: null,
  historyState: "ready",
} as Connection;
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});
it("does not infer successful recovery merely because 60 seconds elapsed", async () => {
  vi.useFakeTimers();
  render(
    <RecoveryCheck
      ready
      messenger={connection}
      zalo={{ ...connection, platform: "zalo" }}
      onError={vi.fn()}
    />,
  );
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Kiểm tra mất mạng 45 giây" }),
    );
  });
  await act(async () => {
    vi.advanceTimersByTime(60000);
  });
  expect(screen.getByText(/đang chờ xác nhận kết nối lại/)).toBeInTheDocument();
  expect(
    screen.queryByText(/Hai connector đã báo kết nối lại/),
  ).not.toBeInTheDocument();
  await act(async () => {
    vi.advanceTimersByTime(60000);
  });
  expect(
    screen.getByText(/Chưa xác nhận phục hồi trong 120 giây/),
  ).toBeInTheDocument();
});
it("requires an observed disconnect for both providers and distinguishes reconnect from catch-up", async () => {
  vi.useFakeTimers();
  const error = vi.fn();
  const view = render(
    <RecoveryCheck
      ready
      messenger={connection}
      zalo={{ ...connection, platform: "zalo" }}
      onError={error}
    />,
  );
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Kiểm tra mất mạng 45 giây" }),
    );
  });
  view.rerender(
    <RecoveryCheck
      ready={false}
      messenger={{ ...connection, phase: "connecting" }}
      zalo={{ ...connection, platform: "zalo", phase: "connecting" }}
      onError={error}
    />,
  );
  await act(async () => {
    vi.advanceTimersByTime(46000);
  });
  view.rerender(
    <RecoveryCheck
      ready
      messenger={connection}
      zalo={{ ...connection, platform: "zalo" }}
      onError={error}
    />,
  );
  expect(
    screen.getByText(/Hai connector đã báo kết nối lại/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Kết nối lại chưa chứng minh nhận đủ tin/),
  ).toBeInTheDocument();
});
