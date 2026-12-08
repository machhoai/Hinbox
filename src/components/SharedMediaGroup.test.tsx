import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Message } from "../contracts";
import { SharedMediaGroup } from "./SharedMediaGroup";
const calls = vi.hoisted(() => ({
  page: vi.fn(),
  queue: vi.fn(),
  visibleMedia: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../api", () => ({ api: { sharedMediaPage: calls.page } }));
vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tauri-apps/api/core")>()),
  convertFileSrc: (id: string) => `uim://${id}`,
}));
vi.mock("../rich-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../rich-api")>()),
  mediaURL: (id: string) => `uim://${id}`,
  mediaThumbnailURL: (id: string, attachment: string) =>
    `uim://${id}/thumbnail/${attachment}`,
  richApi: { queue: calls.queue, visibleMedia: calls.visibleMedia },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function message(i: number): Message {
  return {
    id: `m-${i}`,
    sourceTime: i,
    body: "",
    selfSent: false,
    contentType: "image",
    fixture: false,
    rich: {
      contextAvailable: false,
      recalled: false,
      edited: false,
      replyTo: null,
      replyText: null,
      reactions: [],
      attachments: [
        {
          id: `a-${i}`,
          name: `photo-${i}.png`,
          kind: "image",
          mime: "image/png",
          size: 10,
          state: "ready",
          fileId: `f-${i}`,
        },
      ],
    },
  } as Message;
}
it("loads the next media page on scroll without showing totals or repeating media", async () => {
  calls.page.mockImplementation(
    async (_id: string, _kind: string, before: string | null) =>
      before
        ? [message(0), message(1)]
        : Array.from({ length: 100 }, (_, i) => message(i + 1)),
  );
  render(<SharedMediaGroup conversationId="chat" kind="image" />);
  const list = await screen.findByRole("list", { name: "Ảnh" });
  const newest = await screen.findByRole("button", { name: "photo-100.png" });
  expect(newest.querySelector("img")).toHaveAttribute(
    "src",
    "uim://f-100/thumbnail/a-100",
  );
  expect(screen.queryByAltText("photo-100.png")).not.toBeInTheDocument();
  // A list without a layout box must wait for a real scroll before paging.
  expect(calls.page).toHaveBeenCalledTimes(1);
  Object.defineProperties(list, {
    scrollHeight: { value: 1000, configurable: true },
    clientHeight: { value: 200, configurable: true },
    scrollTop: { value: 790, writable: true, configurable: true },
  });
  fireEvent.scroll(list);
  await screen.findByRole("button", { name: "photo-0.png" });
  expect(calls.page).toHaveBeenCalledWith("chat", "image", "m-1");
  expect(screen.getAllByRole("button", { name: "photo-1.png" })).toHaveLength(
    1,
  );
  expect(screen.queryByText(/100 ảnh/i)).not.toBeInTheDocument();
  expect(screen.queryByText("photo-100.png")).not.toBeInTheDocument();
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
  fireEvent.click(screen.getByRole("button", { name: "photo-100.png" }));
  expect(
    await screen.findByRole("dialog", { name: "Xem media" }),
  ).toBeVisible();
  expect(screen.getByAltText("photo-100.png")).toHaveAttribute(
    "src",
    "uim://f-100",
  );
  fireEvent(screen.getByRole("dialog"), new Event("close"));
  expect(screen.queryByAltText("photo-100.png")).not.toBeInTheDocument();
});
it("waits for a section to open and retries a failed page", async () => {
  calls.page.mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
  render(<SharedMediaGroup conversationId="chat" kind="file" />);
  expect(calls.page).not.toHaveBeenCalled();
  const details = screen.getByText("Tệp").closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  fireEvent.click(
    await screen.findByRole("button", { name: "Chưa tải được. Thử lại" }),
  );
  await waitFor(() => expect(calls.page).toHaveBeenCalledTimes(2));
  expect(calls.visibleMedia).not.toHaveBeenCalled();
});

it("requests pending video from the gallery only on click", async () => {
  const row = message(1);
  Object.assign(row.rich!.attachments[0], {
    kind: "video",
    name: "clip.mp4",
    state: "pending",
    fileId: null,
  });
  calls.page.mockResolvedValue([row]);
  calls.queue.mockResolvedValue("download-id");
  render(<SharedMediaGroup conversationId="chat" kind="video" />);
  const details = screen.getByText("Video").closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  const clip = await screen.findByRole("button", { name: "clip.mp4" });
  expect(calls.queue).not.toHaveBeenCalled();
  fireEvent.click(clip);
  await waitFor(() =>
    expect(calls.queue).toHaveBeenCalledWith("chat", "download", "a-1", ""),
  );
});
