import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { RichMessage } from "./RichMessage";
import type { Message } from "../contracts";
const message: Message = {
  id: "m",
  body: "Hello",
  sourceTime: 1,
  selfSent: true,
  contentType: "text",
  fixture: false,
  rich: {
    contextAvailable: true,
    attachments: [],
    reactions: [
      { emoji: "👍", count: 1, mine: true, people: ["Synthetic peer"] },
    ],
    edited: false,
    recalled: false,
    replyTo: null,
    replyText: null,
  },
};
const capabilities = {
  album: false,
  media: true,
  reply: true,
  reaction: true,
  edit: false,
  recall: true,
  sticker: true,
  maxBytes: 20,
  cancelUpload: "queued_only" as const,
  cancelDownload: true,
};
afterEach(cleanup);
describe("rich message interactions", () => {
  it("renders a text heart as a color emoji while preserving its reaction identity", async () => {
    const action = vi.fn().mockResolvedValue(undefined);
    render(
      <RichMessage
        message={{
          ...message,
          rich: {
            ...message.rich!,
            reactions: [
              { emoji: "❤", count: 1, mine: true, people: ["Heart sender"] },
            ],
          },
        }}
        capabilities={capabilities}
        onAction={action}
        onError={vi.fn()}
        onQuote={vi.fn()}
      />,
    );
    expect(screen.getByRole("img", { name: "❤" })).toHaveStyle({
      backgroundSize: "63.9375em 63.9375em",
    });
    fireEvent.click(screen.getByTitle("Heart sender"));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith("reaction", "m", ""),
    );
  });
  it("shows media actions in the context menu and keeps the attachment card compact", () => {
    const file = {
      id: crypto.randomUUID(),
      name: "sample.pdf",
      kind: "file",
      mime: "application/pdf",
      size: 1024,
      state: "ready",
      fileId: crypto.randomUUID(),
    };
    render(
      <RichMessage
        message={{
          ...message,
          rich: { ...message.rich!, attachments: [file] },
        }}
        capabilities={capabilities}
        onAction={vi.fn()}
        onError={vi.fn()}
        onQuote={vi.fn()}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Tải về" }),
    ).not.toBeInTheDocument();
    fireEvent.contextMenu(screen.getByText("sample.pdf"), {
      clientX: 300,
      clientY: 300,
    });
    expect(screen.getByRole("menuitem", { name: "Tải về" })).toBeEnabled();
    expect(
      screen.getByRole("menuitem", { name: "Hiển thị trong thư mục" }),
    ).toBeEnabled();
  });
  it("opens on a right-click anywhere in the message bubble and closes with Escape", () => {
    const quote = vi.fn();
    render(
      <article>
        <p>Message body target</p>
        <RichMessage
          message={message}
          capabilities={capabilities}
          onAction={vi.fn()}
          onError={vi.fn()}
          onQuote={quote}
        />
      </article>,
    );
    fireEvent.contextMenu(screen.getByText("Message body target"), {
      clientX: 900,
      clientY: 700,
    });
    expect(
      screen.getByRole("menu", { name: "Thao tác tin nhắn" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Trả lời tin nhắn" }));
    expect(quote).toHaveBeenCalledWith(message);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByText("Message body target"), {
      key: "F10",
      shiftKey: true,
    });
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
  it("toggles the selected quick emoji off rather than sending it again", async () => {
    const action = vi.fn().mockResolvedValue(undefined);
    render(
      <RichMessage
        message={message}
        capabilities={capabilities}
        onAction={action}
        onError={vi.fn()}
        onQuote={vi.fn()}
      />,
    );
    fireEvent.contextMenu(
      screen.getByTitle("Synthetic peer").closest("[tabindex]")!,
    );
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Gỡ 👍" }));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith("reaction", "m", ""),
    );
  });
  it("offers Zalo repeated reactions separately from removing an existing emoji", async () => {
    const action = vi.fn().mockResolvedValue(undefined);
    render(
      <RichMessage
        message={message}
        platform="zalo"
        capabilities={capabilities}
        onAction={action}
        onError={vi.fn()}
        onQuote={vi.fn()}
      />,
    );
    fireEvent.contextMenu(
      screen.getByTitle("Synthetic peer").closest("[tabindex]")!,
    );
    fireEvent.change(screen.getByLabelText("Số lần thả cảm xúc"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Thả thêm 5 ❤️" }));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith(
        "reaction",
        "m",
        JSON.stringify({ emoji: "❤️", count: 5, remove: false }),
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("menuitemcheckbox", { name: "Gỡ 👍" }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Gỡ 👍" }));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith(
        "reaction",
        "m",
        JSON.stringify({ emoji: "👍", count: 1, remove: true }),
      ),
    );
  });
  it("opens the extended picker and omits media actions on text", () => {
    render(
      <RichMessage
        message={message}
        capabilities={capabilities}
        onAction={vi.fn()}
        onError={vi.fn()}
        onQuote={vi.fn()}
      />,
    );
    fireEvent.contextMenu(
      screen.getByTitle("Synthetic peer").closest("[tabindex]")!,
    );
    expect(
      screen.queryByRole("menuitem", { name: "Tải về" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Chọn cảm xúc khác" }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Tìm emoji" }), {
      target: { value: "👏" },
    });
    expect(
      screen.getByRole("menuitem", { name: "Thả 👏" }),
    ).toBeInTheDocument();
  });
  it("requires confirmation before recall and hides unavailable edit", async () => {
    const action = vi.fn().mockResolvedValue(undefined);
    render(
      <RichMessage
        message={message}
        capabilities={capabilities}
        onAction={action}
        onError={vi.fn()}
        onQuote={vi.fn()}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Sửa tin" }),
    ).not.toBeInTheDocument();
    fireEvent.contextMenu(
      screen.getByTitle("Synthetic peer").closest("[tabindex]")!,
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Thu hồi tin nhắn" }));
    expect(action).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitem", { name: "Xác nhận thu hồi" }));
    await waitFor(() => expect(action).toHaveBeenCalledWith("recall", "m", ""));
  });
  it("removes the current reaction and exposes the actor names", async () => {
    const action = vi.fn().mockResolvedValue(undefined);
    render(
      <RichMessage
        message={message}
        capabilities={capabilities}
        onAction={action}
        onError={vi.fn()}
        onQuote={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTitle("Synthetic peer"));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith("reaction", "m", ""),
    );
  });
  it("recalled messages expose no media or mutation controls", () => {
    render(
      <RichMessage
        message={{ ...message, rich: { ...message.rich!, recalled: true } }}
        capabilities={capabilities}
        onAction={vi.fn()}
        onError={vi.fn()}
        onQuote={vi.fn()}
      />,
    );
    expect(screen.getByText("Tin nhắn đã được thu hồi")).toBeInTheDocument();
    expect(screen.queryByText("Thao tác tin nhắn")).not.toBeInTheDocument();
  });
});
