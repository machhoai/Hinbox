import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { NotificationSettings } from "./NotificationSettings";
const calls = vi.hoisted(() => ({
  notificationsEnabled: vi.fn(),
  notificationPreview: vi.fn(),
  setNotificationPreview: vi.fn(),
  setNotifications: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/plugin-notification", () => ({
  isPermissionGranted: vi.fn().mockResolvedValue(true),
  requestPermission: vi.fn(),
}));
vi.mock("../api", () => ({ api: calls, errorText: () => "Lỗi thử nghiệm" }));
beforeEach(() => {
  vi.resetAllMocks();
  calls.notificationsEnabled.mockResolvedValue(true);
  calls.notificationPreview.mockResolvedValue(true);
  calls.setNotificationPreview.mockResolvedValue(undefined);
});
afterEach(cleanup);
it("lets the user hide previews and persists the explicit choice", async () => {
  render(<NotificationSettings onError={vi.fn()} />);
  const previewSwitch = screen.getByRole("switch", {
    name: "Hiển thị tên người gửi và nội dung tin",
  });
  await waitFor(() => expect(previewSwitch).toBeEnabled());
  fireEvent.click(previewSwitch);
  await waitFor(() => expect(previewSwitch).not.toBeChecked());
  expect(calls.setNotificationPreview).toHaveBeenCalledWith(false);
});
it("keeps the visible preview preference unchanged when saving fails", async () => {
  calls.setNotificationPreview.mockRejectedValue({ code: "storage_failed" });
  const error = vi.fn();
  render(<NotificationSettings onError={error} />);
  const previewSwitch = screen.getByRole("switch", {
    name: "Hiển thị tên người gửi và nội dung tin",
  });
  await waitFor(() => expect(previewSwitch).toBeEnabled());
  fireEvent.click(previewSwitch);
  await waitFor(() => expect(error).toHaveBeenCalledWith("Lỗi thử nghiệm"));
  expect(previewSwitch).toBeChecked();
});
