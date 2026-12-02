import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MessengerMailbox } from "./MessengerMailbox";
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
} from "./liquid-glass/glass-dropdown-menu";

const calls = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: calls.invoke,
  convertFileSrc: () => "local-media",
}));
afterEach(() => {
  cleanup();
  calls.invoke.mockReset();
});

function openMailbox(folder: "pending" | "spam", name: string) {
  render(
    <GlassDropdownMenu defaultOpen>
      <GlassDropdownMenuContent keepMounted>
        <MessengerMailbox connected folder={folder} />
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>,
  );
  fireEvent.click(screen.getByLabelText(name, { selector: '[role="menuitem"]' }));
}

it("opens matched encrypted history and pages local media without marking the thread read", async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  const conversationId = "00000000-0000-4000-8000-000000000001";
  const row = (id: string, body: string) => ({
    id,
    body,
    sourceTime: 100,
    selfSent: false,
    contentType: "text",
    fixture: false,
  });
  calls.invoke
    .mockResolvedValueOnce({
      complete: true,
      threads: [
        {
          id: "123",
          name: "Hội thoại thử",
          preview: "",
          updatedAt: 100,
          encrypted: true,
          conversationId,
          messages: [],
        },
      ],
    })
    .mockResolvedValueOnce(
      Array.from({ length: 100 }, (_, i) => row(`m${i}`, `Tin ${i}`)),
    )
    .mockResolvedValueOnce([
      {
        ...row("older", "Ảnh cũ"),
        rich: {
          contextAvailable: true,
          reactions: [],
          replyTo: null,
          replyText: null,
          edited: false,
          recalled: false,
          attachments: [
            {
              id: "00000000-0000-4000-8000-000000000002",
              fileId: "00000000-0000-4000-8000-000000000003",
              name: "photo.png",
              kind: "image",
              mime: "image/png",
              size: null,
              state: "ready",
            },
          ],
        },
      },
    ]);
  openMailbox("pending", "Tin nhắn chờ Messenger");
  fireEvent.click(await screen.findByText("Hội thoại thử"));
  fireEvent.click(screen.getByText("Xem lịch sử trên máy"));
  expect(await screen.findByText("Tin 99")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xem tin cũ hơn" }));
  expect(await screen.findByText("Ảnh cũ")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Mở ảnh photo.png" }),
  ).toBeInTheDocument();
  expect(calls.invoke.mock.calls.map(([command]) => command)).toEqual([
    "read_messenger_mailbox",
    "get_messages",
    "get_message_page",
  ]);
  expect(calls.invoke).toHaveBeenLastCalledWith("get_message_page", {
    version: 1,
    conversationId,
    before: "m0",
  });
});

it("reads an uncached Spam thread and shows remote pagination and media limits", async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  const cursor = { id: "first", time: 200 };
  calls.invoke
    .mockResolvedValueOnce({
      complete: true,
      threads: [
        {
          id: "123",
          name: "Spam thử",
          preview: "",
          updatedAt: 200,
          encrypted: false,
          conversationId: null,
          messages: [],
        },
      ],
    })
    .mockResolvedValueOnce({
      messages: [
        { ...cursor, text: "Tin mới", recalled: false, hasMedia: false },
      ],
      next: cursor,
      complete: false,
    })
    .mockResolvedValueOnce({
      messages: [
        { id: "older", time: 100, text: "", recalled: false, hasMedia: true },
      ],
      next: null,
      complete: true,
    });
  openMailbox("spam", "Spam Messenger");
  fireEvent.click(await screen.findByText("Spam thử"));
  fireEvent.click(
    screen.getByRole("button", { name: "Đọc lịch sử từ Messenger" }),
  );
  expect(await screen.findByText("Tin mới")).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Đọc tin cũ hơn từ Messenger" }),
  );
  expect(
    await screen.findByText("Tin nhắn có tệp đính kèm."),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Đã đọc hết lịch sử Messenger trả về."),
  ).toBeInTheDocument();
  expect(calls.invoke).toHaveBeenLastCalledWith(
    "read_messenger_mailbox_history",
    {
      version: 1,
      request: { folder: "spam", thread: "123", before: cursor },
    },
  );
});
