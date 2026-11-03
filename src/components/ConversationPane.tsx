import { useEffect, useRef, useState } from "react";
import {
  Search,
  Phone,
  MoreVertical,
  Paperclip,
  Mic,
  Send,
  Save,
  X,
} from "../icons";
import { MessageBubble, Avatar } from "./DesignSystem";
import { MediaPreview, AudioPreview } from "./SharedMedia";
import { api, errorText } from "../api";
import type { Conversation, Message, OutboxItem } from "../contracts";
import { previewMessages } from "../demo";
export function ConversationPane({
  conversation,
  onError,
  preview = false,
  infoOpen = false,
  onToggleInfo,
  canSend = false,
}: {
  conversation: Conversation;
  onError: (message: string) => void;
  preview?: boolean;
  infoOpen?: boolean;
  onToggleInfo?: () => void;
  canSend?: boolean;
}) {
  const revision = useRef(0);
  const sendingLock = useRef(false);
  const requestId = useRef<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  async function send() {
    if (!canSend || !ready || !draft.trim() || sendingLock.current) return;
    sendingLock.current = true;
    setSubmitting(true);
    requestId.current ??= crypto.randomUUID();
    try {
      await api.queueText(conversation.id, draft, requestId.current);
      requestId.current = null;
      setDraft("");
      setSaved(false);
      setOutbox(await api.outbox(conversation.id));
    } catch (e) {
      onError(errorText(e));
    } finally {
      sendingLock.current = false;
      setSubmitting(false);
    }
  }
  const timeline = useRef<HTMLDivElement>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(true);
  async function loadOlder() {
    if (!messages.length || loadingOlder) return;
    setLoadingOlder(true);
    const height = timeline.current?.scrollHeight ?? 0;
    const top = timeline.current?.scrollTop ?? 0;
    try {
      const rows = await api.messagePage(conversation.id, messages[0].id);
      setMessages((current) => [
        ...rows.filter((row) => !current.some((m) => m.id === row.id)),
        ...current,
      ]);
      setHasOlder(rows.length === 100);
      requestAnimationFrame(() => {
        if (timeline.current)
          timeline.current.scrollTop =
            top + timeline.current.scrollHeight - height;
      });
    } catch (e) {
      onError(errorText(e));
    } finally {
      setLoadingOlder(false);
    }
  }
  const [messages, setMessages] = useState<Message[]>([]),
    [draft, setDraft] = useState(""),
    [ready, setReady] = useState(false),
    [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false),
    [searching, setSearching] = useState(false),
    [query, setQuery] = useState("");
  useEffect(() => {
    let active = true;
    const request = preview
      ? Promise.resolve([previewMessages, ""] as const)
      : Promise.all([
          api.messages(conversation.id),
          api.draft(conversation.id),
        ]);
    request
      .then(([rows, text]) => {
        if (active) {
          setMessages([...rows]);
          setDraft(text);
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) onError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [conversation.id, onError, preview]);
  useEffect(() => {
    if (preview || conversation.fixture) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const [rows, pending] = await Promise.all([
          api.messages(conversation.id),
          api.outbox(conversation.id),
        ]);
        if (active) setOutbox(pending);
        if (active)
          setMessages((current) => {
            const incoming = new Map(rows.map((row) => [row.id, row]));
            return [
              ...current.filter((row) => !incoming.has(row.id)),
              ...rows,
            ].sort(
              (a, b) => a.sourceTime - b.sourceTime || a.id.localeCompare(b.id),
            );
          });
      } catch {
        /* Cached history stays visible during a temporary read failure. */
      } finally {
        if (active) timer = setTimeout(() => void refresh(), 2000);
      }
    }
    timer = setTimeout(() => void refresh(), 2000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [conversation.id, conversation.fixture, preview]);
  async function save(body = draft) {
    const currentRevision = ++revision.current;
    setSaving(true);
    setSaved(false);
    try {
      if (!preview) await api.saveDraft(conversation.id, body);
      if (revision.current === currentRevision) setSaved(true);
    } catch (e) {
      onError(errorText(e));
    } finally {
      if (revision.current === currentRevision) setSaving(false);
    }
  }
  function previewSender(message: Message) {
    return message.selfSent
      ? "Bạn"
      : conversation.kind === "user"
        ? conversation.title
        : message.id === "preview-m1"
          ? "Thảo Linh"
          : "Hoàng An";
  }
  const visible = messages.filter((message) =>
    message.body
      .toLocaleLowerCase("vi")
      .includes(query.toLocaleLowerCase("vi")),
  );
  return (
    <section
      aria-label={`Hội thoại ${conversation.title}`}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--surface)]"
    >
      <header className="flex min-h-[94px] shrink-0 items-center justify-between gap-3 px-6 py-5 max-[1100px]:px-4">
        <div className="min-w-0">
          <h1 className="truncate text-[29px] font-semibold tracking-[-1px] max-[1100px]:text-xl">
            {conversation.title}
          </h1>
          <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
            {preview
              ? `${conversation.kind === "group" ? "6 thành viên mẫu" : "Hội thoại cá nhân mẫu"} · Chưa kết nối`
              : `${conversation.platform === "zalo" ? "Zalo" : "Messenger"} · ${conversation.kind === "group" ? "Nhóm" : "Cá nhân"}${conversation.fixture ? " · Dữ liệu mẫu" : ""}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1 text-[var(--ink-muted)]">
          <button
            aria-label="Tìm kiếm trong tin nhắn"
            aria-expanded={searching}
            onClick={() => {
              setSearching(!searching);
              setQuery("");
            }}
            className="rounded-full p-2 hover:bg-[var(--selected)]"
          >
            <Search size={20} />
          </button>
          <button
            disabled
            aria-label="Gọi thoại"
            title="Cuộc gọi sẽ được bổ sung ở giai đoạn sau"
            className="rounded-full p-2"
          >
            <Phone size={20} />
          </button>
          <button
            aria-label="Thông tin hội thoại"
            aria-expanded={infoOpen}
            onClick={onToggleInfo}
            className={`rounded-full p-2 hover:bg-[var(--selected)] ${infoOpen ? "text-[var(--brand)]" : ""}`}
          >
            <MoreVertical size={21} />
          </button>
        </div>
      </header>
      {!preview &&
      !conversation.fixture &&
      conversation.platform === "messenger" ? (
        <button
          disabled={!canSend}
          onClick={() =>
            void api
              .fetchMessengerHistory(
                conversation.id,
                messages.length
                  ? Math.min(...messages.map((m) => m.sourceTime))
                  : 0,
              )
              .catch((e) => onError(errorText(e)))
          }
          className="mx-6 mb-3 rounded-xl bg-[var(--selected)] px-4 py-2 text-sm"
        >
          Nạp trang lịch sử Messenger cũ hơn · cần khôi phục PIN
        </button>
      ) : null}
      {searching ? (
        <div className="mx-6 mb-3 flex items-center gap-2 rounded-xl bg-[var(--selected)] px-3 py-2">
          <Search size={15} />
          <input
            autoFocus
            aria-label="Tìm trong lịch sử đã tải"
            placeholder="Tìm trong lịch sử đã tải…"
            className="min-w-0 flex-1 bg-transparent text-xs outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            aria-label="Đóng tìm tin"
            onClick={() => {
              setSearching(false);
              setQuery("");
            }}
          >
            <X size={14} />
          </button>
        </div>
      ) : null}
      <div
        ref={timeline}
        aria-live="polite"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-5 max-[1100px]:px-4"
      >
        {!preview && messages.length >= 100 && hasOlder ? (
          <button
            disabled={loadingOlder}
            onClick={() => void loadOlder()}
            className="mx-auto mb-4 block rounded-xl bg-[var(--selected)] px-4 py-2 text-sm"
          >
            {loadingOlder ? "Đang tải…" : "Tải tin cũ hơn trên máy"}
          </button>
        ) : null}
        {!preview && conversation.unread > 0 ? (
          <button
            onClick={() =>
              void api
                .markReadLocal(conversation.id)
                .catch((e) => onError(errorText(e)))
            }
            className="mb-3 rounded-xl bg-[var(--selected)] px-4 py-2 text-sm"
          >
            Đánh dấu đã đọc trên máy
          </button>
        ) : null}
        <div className={preview ? "sr-only" : "mb-4 flex justify-center"}>
          <span className="rounded-full bg-[var(--selected)] px-3 py-1 text-[9px] font-medium tracking-wide text-[var(--ink-subtle)]">
            {preview
              ? "BẢN XEM MẪU · NỘI DUNG MINH HỌA"
              : "PHẦN LỊCH SỬ ĐÃ TẢI"}
          </span>
        </div>
        <div className="mx-auto flex w-full flex-col gap-2.5">
          {visible.map((message, index) => (
            <div
              key={message.id}
              className={`flex items-end gap-2.5 ${message.selfSent ? "flex-row-reverse" : ""}`}
            >
              {preview &&
              !message.selfSent &&
              visible[index + 1] &&
              !visible[index + 1].selfSent &&
              previewSender(visible[index + 1]) === previewSender(message) ? (
                <div className="w-14 shrink-0" />
              ) : preview ? (
                <Avatar name={previewSender(message)} size="chat" illustrated />
              ) : null}
              <div
                className={`flex min-w-0 flex-1 ${message.selfSent ? "justify-end" : ""}`}
              >
                <MessageBubble
                  message={message}
                  showReaction={!preview || message.id !== "preview-m2"}
                  sender={
                    preview && !message.selfSent
                      ? previewSender(message)
                      : undefined
                  }
                />
              </div>
            </div>
          ))}
          {outbox
            .filter((item) => !item.echoed)
            .map((item) => (
              <div
                key={item.id}
                className="ml-auto max-w-[80%] rounded-xl bg-[var(--brand-soft)] px-4 py-3"
              >
                <p className="whitespace-pre-wrap break-words text-sm">
                  {item.body}
                </p>
                <p
                  role="status"
                  className="mt-2 text-xs text-[var(--ink-muted)]"
                >
                  {
                    {
                      queued: "Đang chờ gửi",
                      sending: "Đang gửi…",
                      accepted: "Nền tảng đã chấp nhận",
                      failed: "Không gửi được",
                      unknown:
                        "Chưa rõ kết quả · kiểm tra trên nền tảng trước khi gửi lại",
                    }[item.state]
                  }
                </p>
              </div>
            ))}
          {!visible.length && ready ? (
            <p className="py-10 text-center text-xs text-[var(--ink-muted)]">
              {query
                ? "Không có tin khớp từ khóa."
                : "Chưa có tin nhắn trong phần lịch sử này."}
            </p>
          ) : null}
          {preview && !query ? (
            <>
              <div className="ml-[66px] pt-1">
                <MediaPreview />
              </div>
              <div className="flex items-end gap-2.5">
                <Avatar name="Minh Anh" size="chat" illustrated />
                <div className="rounded-[18px] bg-[var(--brand-soft)] px-4 py-2.5">
                  <p className="mb-2 text-[11px] font-bold text-[var(--ink-muted)]">
                    Minh Anh
                  </p>
                  <AudioPreview />
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
      <div className="shrink-0 px-6 pb-2 pt-3 max-[1100px]:px-3">
        <div className="rounded-[18px] bg-[var(--brand-soft)] px-3 py-1">
          <label className="sr-only" htmlFor="draft">
            Bản nháp riêng cho hội thoại
          </label>
          <div className="flex items-end gap-2">
            <button
              disabled
              aria-label="Đính kèm tệp"
              title="Đính kèm media sẽ có khi tích hợp connector"
              className="mb-2 p-1.5 text-[var(--ink-muted)]"
            >
              <Paperclip size={20} />
            </button>
            <textarea
              id="draft"
              rows={1}
              placeholder="Nhập tin nhắn…"
              value={draft}
              disabled={!ready || submitting}
              maxLength={8000}
              onChange={(e) => {
                setDraft(e.target.value);
                requestId.current = null;
                setSaved(false);
                void save(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.ctrlKey && e.key === "Enter") {
                  e.preventDefault();
                  void save();
                }
              }}
              className="max-h-[120px] min-h-[45px] min-w-0 flex-1 resize-none bg-transparent py-3 text-[14px] leading-6 text-[var(--ink)] outline-none placeholder:text-[var(--ink-subtle)]"
            />
            <button
              disabled
              aria-label="Ghi âm"
              title="Ghi âm sẽ được bổ sung sau"
              className="mb-2 p-1.5 text-[var(--ink-muted)]"
            >
              <Mic size={19} />
            </button>
            <button
              aria-label="Lưu nháp"
              title="Lưu nháp · Ctrl+Enter"
              disabled={!ready || saving}
              onClick={() => void save()}
              className="mb-1 rounded-xl p-2 text-[var(--ink-muted)] hover:bg-[var(--selected)]"
            >
              <Save size={18} />
            </button>
            <button
              disabled={!canSend || !ready || submitting || !draft.trim()}
              aria-label="Gửi"
              title={
                canSend
                  ? `Gửi qua tài khoản ${conversation.platform === "zalo" ? "Zalo" : "Messenger"} của hội thoại này`
                  : "Kết nối tài khoản của hội thoại để gửi"
              }
              onClick={() => void send()}
              className="mb-1 rounded-xl p-2 text-[var(--brand)]"
            >
              <Send size={19} />
            </button>
          </div>
        </div>
        <div
          role="status"
          className="flex min-h-5 items-center justify-between px-3 pt-1.5 text-[9px] text-[var(--ink-subtle)]"
        >
          <span>
            {saved
              ? preview
                ? "Đã giữ nháp trong bản xem mẫu"
                : "Đã lưu trên máy"
              : preview
                ? "Bản xem mẫu không gửi tin lên nền tảng."
                : "Bản nháp được tự động lưu trên máy."}
          </span>
          <span className="ml-2 shrink-0">
            {saving ? "Đang lưu…" : "Ctrl + Enter"}
          </span>
        </div>
      </div>
    </section>
  );
}
