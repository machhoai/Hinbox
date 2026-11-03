import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WindowTitleBar } from "./WindowTitleBar";
const calls = vi.hoisted(() => ({
  native: vi.fn(() => true),
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: calls.native }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => calls }));
beforeEach(() => {
  vi.resetAllMocks();
  calls.native.mockReturnValue(true);
});
afterEach(cleanup);
it("keeps window controls accessible and reports native failures", async () => {
  const onError = vi.fn();
  render(<WindowTitleBar onError={onError} />);
  fireEvent.click(screen.getByRole("button", { name: "Thu nhỏ cửa sổ" }));
  await waitFor(() => expect(calls.minimize).toHaveBeenCalledOnce());
  fireEvent.click(
    screen.getByRole("button", { name: "Phóng to hoặc khôi phục cửa sổ" }),
  );
  await waitFor(() => expect(calls.toggleMaximize).toHaveBeenCalledOnce());
  calls.close.mockRejectedValueOnce(new Error("native denied"));
  fireEvent.click(screen.getByRole("button", { name: "Đóng ứng dụng" }));
  await waitFor(() =>
    expect(onError).toHaveBeenCalledWith(
      "Không thể điều khiển cửa sổ. Hãy thử lại.",
    ),
  );
});
it("disables desktop commands in a browser preview", () => {
  calls.native.mockReturnValue(false);
  render(<WindowTitleBar onError={vi.fn()} />);
  for (const button of screen.getAllByRole("button"))
    expect(button).toBeDisabled();
});
