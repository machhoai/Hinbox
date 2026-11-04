import { useEffect, useRef, useState } from "react";
import { Search, Phone, MoreVertical, Send, Save, X } from "../icons";
import { MessageBubble, Avatar } from "./DesignSystem";
import { MediaPreview, AudioPreview } from "./SharedMedia";
import { api, errorText } from "../api";
import type { Conversation, Message, OutboxItem } from "../contracts";
import { previewMessages } from "../demo";
import { RichMessage } from "./RichMessage";
import { MediaComposer } from "./MediaComposer";
import { useConversationActivity } from "./useConversationActivity";
import { olderHistoryPage } from "../older-history";
import { joinsMessages, bubblePosition } from "../message-grouping";
import {
  richApi,
  mediaURL,
  type Action,
  type Capabilities,
  type RichOperation,
} from "../rich-api";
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
  const stickerLock = useRef(false);
  const [sendingSticker, setSendingSticker] = useState(false);
  const requestId = useRef<{ id: string; body: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [operations, setOperations] = useState<RichOperation[]>([]);
  const [quote, setQuote] = useState<{
    message: Message;
    edit: boolean;
  } | null>(null);
  useEffect(() => {
    if (preview || conversation.fixture) return;
    let active = true;
    void richApi
      .capabilities(conversation.id)
      .then((value) => {
        if (active) setCapabilities(value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [conversation.id, conversation.fixture, preview]);
  async function action(operation: Action, targetId: string, body = "") {
    await richApi.queue(conversation.id, operation, targetId, body);
    setOperations(await richApi.operations(conversation.id));
  }
  async function send() {
    if (!canSend || !ready || !draft.trim() || sendingLock.current) return;
    follow();
    sendingLock.current = true;
    setSubmitting(true);
    const body = draft;
    if (!requestId.current || requestId.current.body !== body)
      requestId.current = { id: crypto.randomUUID(), body };
    try {
      if (quote) {
        await richApi.queue(
          conversation.id,
          quote.edit ? "edit" : "reply",
          quote.message.id,
          body,
          undefined,
          requestId.current.id,
        );
        setQuote(null);
      } else await api.queueText(conversation.id, body, requestId.current.id);
      requestId.current = null;
      setDraft((current) => (current === body ? "" : current));
      setSaved(false);
      setOutbox(await api.outbox(conversation.id));
    } catch (e) {
      onError(errorText(e));
    } finally {
      sendingLock.current = false;
      setSubmitting(false);
    }
  }
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [historyNotice, setHistoryNotice] = useState("");
  const olderRequest = useRef<AbortController | null>(null);
  const olderCooldown = useRef(false);
  const cooldownTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const topEntered = useRef(false);
  useEffect(
    () => () => {
      olderRequest.current?.abort();
      clearTimeout(cooldownTimer.current);
    },
    [conversation.id],
  );
  async function loadOlder() {
    if (
      !ready ||
      preview ||
      conversation.fixture ||
      query ||
      olderRequest.current ||
      olderCooldown.current
    )
      return;
    const controller = new AbortController();
    olderRequest.current = controller;
    setLoadingOlder(true);
    setHistoryNotice("");
    try {
      const { rows, notice } = await olderHistoryPage(
        conversation.id,
        messages[0],
        conversation.platform === "messenger" && canSend,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setHistoryNotice(notice);
      if (rows.length) {
        hold();
        const { height, top } = metrics();
        setMessages((current) => {
          const byId = new Map(current.map((row) => [row.id, row]));
          for (const row of rows) if (!byId.has(row.id)) byId.set(row.id, row);
          return [...byId.values()].sort(
            (a, b) => a.sourceTime - b.sourceTime || a.id.localeCompare(b.id),
          );
        });
        restoreOlder(height, top);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setHistoryNotice("Không tải được tin cũ. Cuộn lên đầu để thử lại.");
        onError(errorText(e));
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoadingOlder(false);
        olderCooldown.current = true;
        cooldownTimer.current = setTimeout(() => {
          olderCooldown.current = false;
        }, 1000);
        olderRequest.current = null;
      }
    }
  }
  const [messages, setMessages] = useState<Message[]>([]),
    [draft, setDraft] = useState(""),
    [ready, setReady] = useState(false),
    [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false),
    [searching, setSearching] = useState(false),
    [query, setQuery] = useState("");
  const {
    setTimeline,
    setContent,
    onScroll,
    follow,
    hold,
    metrics,
    restoreOlder,
  } = useConversationActivity({
    conversationId: conversation.id,
    messages,
    ready,
    enabled: !preview && !conversation.fixture,
    query,
    onError,
  });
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
        const richPending = await richApi.operations(conversation.id);
        if (active) setOperations(richPending);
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
      <header className="flex min-h-[50px] shrink-0 items-start justify-between gap-3 p-4 max-[1100px]:px-4">
        <div className="min-w-0">
          <h1 className="truncate text-[29px] font-semibold tracking-[-1px] max-[1100px]:text-xl">
            {conversation.title}
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)]">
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
      {!preview && (loadingOlder || historyNotice) ? (
        <p
          role="status"
          className="mx-6 mb-2 text-center text-xs text-[var(--ink-muted)]"
        >
          {loadingOlder ? "Đang tải tin nhắn cũ…" : historyNotice}
        </p>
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
        ref={setTimeline}
        onScroll={(e) => {
          onScroll();
          const nearTop = e.currentTarget.scrollTop <= 48;
          if (!nearTop) topEntered.current = false;
          else if (!topEntered.current) {
            topEntered.current = true;
            void loadOlder();
          }
        }}
        onWheel={(e) => {
          if (e.deltaY < 0 && e.currentTarget.scrollTop <= 48) void loadOlder();
        }}
        data-testid="message-timeline"
        aria-live="polite"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-5 max-[1100px]:px-4"
      >
        <div className={preview ? "sr-only" : "mb-4 flex justify-center"}>
          <span className="rounded-full bg-[var(--selected)] px-3 py-1 text-[9px] font-medium tracking-wide text-[var(--ink-subtle)]">
            {preview
              ? "BẢN XEM MẪU · NỘI DUNG MINH HỌA"
              : "PHẦN LỊCH SỬ ĐÃ TẢI"}
          </span>
        </div>
        <div ref={setContent} className="mx-auto flex w-full flex-col">
          {visible.map((message, index) => {
            const previous =
              !query &&
              joinsMessages(
                visible[index - 1],
                message,
                conversation.kind,
                previewSender,
              );
            const next =
              !query &&
              joinsMessages(
                message,
                visible[index + 1],
                conversation.kind,
                previewSender,
              );
            const position = bubblePosition(previous, next);
            const sender = preview
              ? previewSender(message)
              : message.senderName ||
                (conversation.kind === "user"
                  ? conversation.title
                  : "Người gửi chưa rõ");
            return (
              <div
                key={message.id}
                id={`message-${message.id}`}
                data-message-group-position={position}
                className={`flex items-end gap-2.5 ${index === 0 ? "" : previous ? "mt-[3px]" : "mt-3"} ${message.selfSent ? "flex-row-reverse" : ""}`}
              >
                {!message.selfSent ? (
                  next ? (
                    <div
                      className={preview ? "w-14 shrink-0" : "w-8 shrink-0"}
                    />
                  ) : (
                    <Avatar
                      name={sender}
                      size={preview ? "chat" : "bubble"}
                      illustrated={preview}
                    />
                  )
                ) : null}
                <div
                  className={`flex min-w-0 flex-1 flex-col ${message.selfSent ? "items-end" : "items-start"}`}
                >
                  {!previous && !message.selfSent ? (
                    <p
                      data-sender-label
                      className="mb-1 ml-3 max-w-full truncate text-xs font-medium text-[var(--ink-muted)]"
                    >
                      {sender}
                    </p>
                  ) : null}
                  <MessageBubble
                    message={message}
                    group={conversation.kind === "group"}
                    showReaction={!preview || message.id !== "preview-m2"}
                    position={position}
                  >
                    {!preview && !conversation.fixture ? (
                      <RichMessage
                        platform={conversation.platform}
                        message={message}
                        capabilities={canSend ? capabilities : null}
                        onAction={action}
                        onError={onError}
                        onQuote={(row, edit = false) => {
                          setQuote({ message: row, edit });
                          requestId.current = null;
                          if (edit) setDraft(row.body);
                          document.getElementById("draft")?.focus();
                        }}
                      />
                    ) : null}
                  </MessageBubble>
                </div>
              </div>
            );
          })}
          {outbox
            .filter((item) => !item.echoed)
            .map((item) => (
              <div key={item.id} className="mt-3 flex justify-end">
                <MessageBubble
                  group={conversation.kind === "group"}
                  status={item.state}
                  message={{
                    id: item.id,
                    body: item.body,
                    sourceTime: item.createdAt ?? 0,
                    selfSent: true,
                    fixture: false,
                    contentType: "text",
                  }}
                />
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
          {operations
            .filter(
              (o) =>
                ["failed", "unknown"].includes(o.state) &&
                !["download", "read"].includes(o.operation),
            )
            .slice(0, 2)
            .map((o) => (
              <p
                key={o.id}
                role="alert"
                className="mb-2 rounded-lg bg-[var(--selected)] p-2 text-xs"
              >
                {o.state === "unknown"
                  ? "Chưa xác định kết quả thao tác. Kiểm tra trên nền tảng trước khi thử lại."
                  : "Không thể hoàn tất thao tác. Kiểm tra kết nối và thử lại."}
              </p>
            ))}
          <label className="sr-only" htmlFor="draft">
            Bản nháp riêng cho hội thoại
          </label>
          {!preview && !conversation.fixture ? (
            <div className="mb-2 flex flex-wrap gap-2 text-xs text-[var(--ink)]">
              <details className="rounded-lg bg-[var(--selected)] px-3 py-2">
                <summary className="cursor-pointer">Emoji</summary>
                <div
                  aria-label="Chọn emoji cho bản nháp"
                  className="mt-2 flex max-w-64 flex-wrap gap-1"
                >
                  {[
                    "😀",
                    "😊",
                    "😂",
                    "❤️",
                    "👍",
                    "🎉",
                    "🙏",
                    "😮",
                    "😢",
                    "😡",
                    "✅",
                    "🔥",
                  ].map((emoji) => (
                    <button
                      key={emoji}
                      disabled={!ready || submitting}
                      aria-label={`Chèn ${emoji}`}
                      className="min-h-9 min-w-9 rounded-lg text-lg hover:bg-[var(--brand-soft)]"
                      onClick={() => {
                        const text = (draft + emoji).slice(0, 8000);
                        setDraft(text);
                        requestId.current = null;
                        setSaved(false);
                        void save(text);
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </details>
              {capabilities?.sticker ? (
                <details className="rounded-lg bg-[var(--selected)] px-3 py-2">
                  <summary className="cursor-pointer">Nhãn dán đã nhận</summary>
                  <div className="mt-2 flex max-h-36 max-w-72 flex-wrap gap-2 overflow-y-auto">
                    {messages
                      .filter(
                        (m) =>
                          m.contentType === "sticker" &&
                          m.rich?.contextAvailable &&
                          !m.rich.recalled,
                      )
                      .slice(-20)
                      .map((m) => (
                        <button
                          key={m.id}
                          disabled={!canSend || sendingSticker}
                          aria-label="Gửi nhãn dán đã nhận"
                          className="grid min-h-12 min-w-12 place-items-center rounded-lg bg-[var(--surface)] p-2 disabled:opacity-40"
                          onClick={() => {
                            if (stickerLock.current) return;
                            stickerLock.current = true;
                            setSendingSticker(true);
                            void action("sticker", m.id)
                              .catch((e) => onError(errorText(e)))
                              .finally(() => {
                                stickerLock.current = false;
                                setSendingSticker(false);
                              });
                          }}
                        >
                          {m.rich?.attachments[0]?.fileId ? (
                            <img
                              className="size-12 object-contain"
                              src={mediaURL(m.rich.attachments[0].fileId)}
                              alt="Nhãn dán"
                            />
                          ) : (
                            "Gửi nhãn dán"
                          )}
                        </button>
                      ))}
                    {!messages.some(
                      (m) =>
                        m.contentType === "sticker" &&
                        m.rich?.contextAvailable &&
                        !m.rich.recalled,
                    ) ? (
                      <p className="max-w-60 text-[var(--ink-muted)]">
                        Chưa có nhãn dán trong phần lịch sử đã tải. Nhận hoặc
                        tải lại lịch sử để chọn.
                      </p>
                    ) : null}
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}
          {!preview && !conversation.fixture ? (
            <MediaComposer
              onAlbum={
                capabilities?.album
                  ? async (files, clientId) => {
                      await richApi.album(conversation.id, files, clientId);
                      setOperations(await richApi.operations(conversation.id));
                    }
                  : undefined
              }
              disabled={!canSend || !capabilities?.media}
              onError={onError}
              onSend={async (file) => {
                await richApi.queue(
                  conversation.id,
                  "media",
                  null,
                  "",
                  file,
                  file.id,
                );
                setOperations(await richApi.operations(conversation.id));
              }}
            />
          ) : null}
          {quote ? (
            <div className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--selected)] p-3 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {quote.edit ? "Sửa tin" : "Trả lời"}: {quote.message.body}
              </span>
              <button
                aria-label="Hủy trả lời hoặc chỉnh sửa"
                onClick={() => setQuote(null)}
                className="p-2"
              >
                <X size={16} />
              </button>
            </div>
          ) : null}
          <div className="flex items-end gap-2">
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
