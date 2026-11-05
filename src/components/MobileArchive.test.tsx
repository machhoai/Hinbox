import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MobileArchive } from "./MobileArchive";
const calls = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: calls.invoke }));
vi.mock("../api", () => ({ errorText: () => "Không thể đọc kho lịch sử" }));
beforeEach(() => {
  vi.resetAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});
afterEach(cleanup);
it("reads an archived thread without exposing message actions or claiming media is downloaded", async () => {
  calls.invoke
    .mockResolvedValueOnce({
      items: [{ id: "a".repeat(64), kind: "user", count: 1, time: 0 }],
      hasMore: false,
    })
    .mockResolvedValueOnce({
      items: [
        {
          id: "m",
          time: 0,
          selfSent: false,
          sender: "Unknown",
          body: "Archived fixture",
          type: "image",
          reason: "unmapped_conversation",
          media: [{ name: "fixture.png", kind: "image", size: null }],
        },
      ],
      hasMore: false,
    });
  render(<MobileArchive />);
  fireEvent.click(screen.getByText("Xem kho lịch sử điện thoại"));
  fireEvent.click(await screen.findByText("Hội thoại · aaaaaaaa"));
  expect(await screen.findByText("Archived fixture")).toBeInTheDocument();
  expect(screen.getByText("fixture.png · chưa tải tệp")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Gửi" })).not.toBeInTheDocument();
  expect(calls.invoke).toHaveBeenLastCalledWith("get_mobile_archive", {
    version: 1,
    threadId: "a".repeat(64),
    offset: 0,
  });
  fireEvent.click(screen.getByText("Đóng"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("shows a filtered error and permits retry after an archive read fails", async () => {
  calls.invoke.mockRejectedValueOnce(Error("private transport details"));
  render(<MobileArchive />);
  fireEvent.click(screen.getByText("Xem kho lịch sử điện thoại"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Không thể đọc kho lịch sử",
  );
  expect(
    screen.queryByText("private transport details"),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByText("Đóng")).toBeEnabled());
});
