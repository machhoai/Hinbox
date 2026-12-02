import { invoke } from "@tauri-apps/api/core";
import { useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";
import { api } from "../api";
import type { Message } from "../contracts";
import { AlertCircle, Archive, Inbox, X } from "../icons";
import { richApi } from "../rich-api";
import { AttachmentCard } from "./AttachmentCard";
import { GlassDropdownMenuItem } from "./liquid-glass/glass-dropdown-menu";

const mailboxSchema = z.object({
  complete: z.boolean(),
  threads: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      preview: z.string(),
      updatedAt: z.number(),
      encrypted: z.boolean(),
      conversationId: z.string().uuid().nullable(),
      messages: z.array(z.object({ text: z.string(), time: z.number() })),
    }),
  ),
});
type Mailbox = z.infer<typeof mailboxSchema>;
const historySchema = z.object({
  messages: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      time: z.number(),
      recalled: z.boolean(),
      hasMedia: z.boolean(),
    }),
  ),
  next: z.object({ id: z.string(), time: z.number() }).nullable(),
  complete: z.boolean(),
});
type RemoteHistory = z.infer<typeof historySchema>;
const folders = {
  pending: {
    name: "tin nhắn chờ",
    label: "Tin nhắn chờ Messenger",
    shortcut: "Tin nhắn chờ",
    Icon: Inbox,
  },
  spam: {
    name: "tin nhắn rác",
    label: "Spam Messenger",
    shortcut: "Spam",
    Icon: AlertCircle,
  },
  archived: {
    name: "đoạn chat đã lưu trữ",
    label: "Lưu trữ Messenger",
    shortcut: "Lưu trữ",
    Icon: Archive,
  },
};
const pageSize = 20;
const buttonClass =
  "rounded-xl bg-[var(--selected)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[var(--brand)] disabled:opacity-50";

export function MessengerMailbox({
  connected,
  folder,
  onClose,
  style,
}: {
  connected: boolean;
  folder: keyof typeof folders;
  onClose?: () => void;
  style?: CSSProperties;
}) {
  const { name, label, shortcut, Icon } = folders[folder];
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const activeRequest = useRef(0);
  const running = useRef(false);
  const [mailbox, setMailbox] = useState<Mailbox | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(pageSize);

  async function load() {
    if (running.current || !connected) return;
    running.current = true;
    const request = ++activeRequest.current;
    setLoading(true);
    setFailed(false);
    try {
      const result = mailboxSchema.parse(
        await invoke("read_messenger_mailbox", { version: 1, folder }),
      );
      if (activeRequest.current === request) {
        setMailbox(result);
        setVisible(pageSize);
      }
    } catch {
      if (activeRequest.current === request) setFailed(true);
    } finally {
      running.current = false;
      setLoading(false);
    }
  }

  function close() {
    ++activeRequest.current;
    setMailbox(null);
    setFailed(false);
    setVisible(pageSize);
    onClose?.();
  }

  return (
    <>
      <GlassDropdownMenuItem
        aria-label={label}
        aria-haspopup="dialog"
        style={style}
        onSelect={() => {
          dialog.current?.showModal();
          void load();
        }}
      >
        <Icon size={16} aria-hidden="true" />
        <span>{shortcut}</span>
      </GlassDropdownMenuItem>
      {createPortal(
        <dialog
          ref={dialog}
          aria-labelledby={title}
          onClose={close}
          className="mx-auto my-auto w-[min(92vw,42rem)] max-h-[85vh] overflow-auto rounded-2xl bg-[var(--surface)] p-5 text-[var(--ink)] shadow-xl backdrop:bg-black/35"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id={title} className="text-lg font-semibold">
              {label}
            </h2>
            <button
              type="button"
              aria-label="Đóng"
              className={buttonClass}
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </div>
          {!connected ? (
            <p role="status">Kết nối Messenger để đọc {name}.</p>
          ) : (
            <>
              <button
                type="button"
                className={buttonClass}
                disabled={loading}
                onClick={() => void load()}
              >
                Làm mới
              </button>
              {loading && (
                <p role="status" className="my-3">
                  Đang tải {name}…
                </p>
              )}
              {failed && (
                <p role="alert" className="my-3">
                  Không tải được {name}. Hãy thử lại.
                </p>
              )}
              {mailbox && !mailbox.complete && (
                <p role="status" className="my-3">
                  Nguồn mới trả một phần danh sách.
                </p>
              )}
              {mailbox?.complete && mailbox.threads.length === 0 && (
                <p className="my-3">
                  Không có {name} trong dữ liệu Messenger trả về.
                </p>
              )}
              {!!mailbox?.threads.length && (
                <ul className="mt-3 space-y-2">
                  {mailbox.threads.slice(0, visible).map((thread) => (
                    <li key={thread.id}>
                      <details className="rounded-xl border border-[var(--divider)] px-3 py-2">
                        <summary className="cursor-pointer break-words font-semibold">
                          {thread.name}
                        </summary>
                        {thread.encrypted ? (
                          <p className="mt-2 text-sm text-[var(--ink-muted)]">
                            Hội thoại mã hóa. Nội dung chưa có trong nguồn này.
                          </p>
                        ) : (
                          <div className="mt-2 space-y-2 text-sm">
                            {thread.messages.length ? (
                              thread.messages.map((message, index) => (
                                <p
                                  key={index}
                                  className="whitespace-pre-wrap break-words"
                                >
                                  {message.text}
                                </p>
                              ))
                            ) : (
                              <p className="whitespace-pre-wrap break-words">
                                {thread.preview ||
                                  "Messenger chưa trả nội dung cho hội thoại này."}
                              </p>
                            )}
                            <p className="text-[var(--ink-muted)]">
                              Hiển thị nội dung có trong phản hồi danh sách.
                            </p>
                          </div>
                        )}
                        {thread.conversationId && (
                          <MailboxHistory
                            key={thread.conversationId}
                            conversationId={thread.conversationId}
                          />
                        )}
                        {!thread.encrypted && (
                          <MailboxRemoteHistory
                            folder={folder}
                            thread={thread.id}
                          />
                        )}
                      </details>
                    </li>
                  ))}
                </ul>
              )}
              {mailbox && visible < mailbox.threads.length && (
                <button
                  type="button"
                  className={`${buttonClass} mt-3`}
                  onClick={() => setVisible(visible + pageSize)}
                >
                  Xem thêm
                </button>
              )}
            </>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}

function MailboxRemoteHistory({
  folder,
  thread,
}: {
  folder: keyof typeof folders;
  thread: string;
}) {
  const [history, setHistory] = useState<RemoteHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function load() {
    setLoading(true);
    setFailed(false);
    try {
      const page = historySchema.parse(
        await invoke("read_messenger_mailbox_history", {
          version: 1,
          request: { folder, thread, before: history?.next ?? null },
        }),
      );
      const previous = history?.messages ?? [];
      const existing = new Set(previous.map((row) => row.id));
      setHistory({
        ...page,
        messages: [
          ...page.messages.filter((row) => !existing.has(row.id)),
          ...previous,
        ],
      });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-[var(--divider)] pt-3">
      {(!history || history.next) && (
        <button
          type="button"
          className={buttonClass}
          disabled={loading}
          onClick={() => void load()}
        >
          {history ? "Đọc tin cũ hơn từ Messenger" : "Đọc lịch sử từ Messenger"}
        </button>
      )}
      {loading && <p role="status">Đang đọc từ Messenger…</p>}
      {failed && (
        <p role="alert">
          Chưa đọc được lịch sử. Hãy làm mới nếu hội thoại đã chuyển hộp.
        </p>
      )}
      {history && !history.next && (
        <p className="text-xs text-[var(--ink-muted)]">
          {history.complete
            ? "Đã đọc hết lịch sử Messenger trả về."
            : "Messenger chưa xác nhận đã hết lịch sử."}
        </p>
      )}
      {history && history.messages.length > 0 && (
        <ol className="space-y-2">
          {history.messages.map((message) => (
            <li
              key={message.id}
              className="rounded-lg bg-[var(--selected)] p-2 text-sm"
            >
              <p className="text-xs text-[var(--ink-muted)]">
                {new Date(message.time).toLocaleString("vi-VN")}
              </p>
              <p className="whitespace-pre-wrap break-words">
                {message.recalled
                  ? "Tin nhắn đã được thu hồi."
                  : message.text ||
                    (message.hasMedia
                      ? "Tin nhắn có tệp đính kèm."
                      : "Messenger chưa trả văn bản cho tin này.")}
              </p>
              {message.hasMedia && (
                <p className="text-xs text-[var(--ink-muted)]">
                  Tệp trong lượt đọc này chưa thể mở.
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function MailboxHistory({ conversationId }: { conversationId: string }) {
  const [rows, setRows] = useState<Message[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [end, setEnd] = useState(false);

  async function load() {
    setLoading(true);
    setFailed(false);
    try {
      const first = rows?.[0];
      const page = first
        ? await api.messagePage(conversationId, first.id)
        : await api.messages(conversationId);
      setRows([...page.filter((row) => !row.fixture), ...(rows ?? [])]);
      setEnd(page.length < 100);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-[var(--divider)] pt-3">
      {rows === null || !end ? (
        <button
          type="button"
          className={buttonClass}
          disabled={loading}
          onClick={() => void load()}
        >
          {rows === null ? "Xem lịch sử trên máy" : "Xem tin cũ hơn"}
        </button>
      ) : null}
      {loading && <p role="status">Đang đọc lịch sử trên máy…</p>}
      {failed && <p role="alert">Không đọc được lịch sử trên máy.</p>}
      {rows && end && (
        <p className="text-xs text-[var(--ink-muted)]">
          Đã đọc hết phần lịch sử có trên máy.
        </p>
      )}
      {rows && rows.length > 0 && (
        <ol className="space-y-2">
          {rows.map((message) => (
            <li
              key={message.id}
              className="rounded-lg bg-[var(--selected)] p-2 text-sm"
            >
              <p className="text-xs text-[var(--ink-muted)]">
                {message.selfSent
                  ? "Bạn"
                  : message.senderName || "Người gửi chưa rõ"}
                {" · "}
                {new Date(message.sourceTime).toLocaleString("vi-VN")}
              </p>
              {message.rich?.recalled ? (
                <p>Tin nhắn đã được thu hồi.</p>
              ) : (
                <>
                  <p className="whitespace-pre-wrap break-words">
                    {message.body}
                  </p>
                  {message.rich?.attachments.map((file) => (
                    <AttachmentCard
                      key={file.id}
                      file={file}
                      compact
                      download={async () => {
                        await richApi.queue(
                          conversationId,
                          "download",
                          file.id,
                        );
                      }}
                    />
                  ))}
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
