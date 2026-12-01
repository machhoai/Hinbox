import { Fragment, memo, useCallback, useEffect, useRef, useState } from "react";
import { watchDatabase } from "../database-updates";
import { mergeMessages, retainData } from "../poll-data";
import { messageDay } from "../message-dates";
import { MessageDateSeparator } from "./MessageDateSeparator";
import {
    Search,
    Phone,
    MoreVertical,
    Send,
    Sticker,
    Ticket,
    ThumbsUp,
    X,
} from "../icons";
import { MessageBubble, Avatar } from "./DesignSystem";
import { EmojiText } from "./Emoji";
import { ExpressionPicker } from "./ExpressionPicker";
import { api, errorText } from "../api";
import type { Conversation, Mention, Message, OutboxItem } from "../contracts";
import { RichMessage } from "./RichMessage";
import { MediaComposer } from "./MediaComposer";
import { ComposerInput } from "./ComposerInput";
import { shiftMentions } from "../mentions";
import { useConversationActivity } from "./useConversationActivity";
import { olderHistoryPage } from "../older-history";
import { joinsMessages, bubblePosition } from "../message-grouping";
import {
    richApi,
    mediaThumbnailURL,
    type StagedFile,
    type Action,
    type Capabilities,
    type RichOperation,
} from "../rich-api";
import { useVisibleMedia } from "../visible-media";
import { MessageContextMenu } from "./MessageContextMenu";
import { callMessageBody } from "../message-presentation";

export const ConversationPane = memo(function ConversationPane({
    conversation,
    onError,
    infoOpen = false,
    onToggleInfo,
    canSend = false,
    quickEmoji,
    quickEmojiImage,
}: {
    conversation: Conversation;
    onError: (message: string) => void;
    infoOpen?: boolean;
    onToggleInfo?: () => void;
    canSend?: boolean;
    quickEmoji?: string;
    quickEmojiImage?: string;
}) {
    const messengerConversation = conversation.platform === "messenger" && !conversation.fixture;
    const sendingLock = useRef(false);
    const draftValue = useRef("");
    const mentionsRef = useRef<Mention[]>([]);
    const [mentions, setMentions] = useState<Mention[]>([]);
    const [draft, setDraft] = useState("");
    const mentionGroup = conversation.kind === "group" && !conversation.fixture;
    function replaceMentions(next: Mention[]) {
        mentionsRef.current = next;
        setMentions(next);
    }
    function updateDraft(text: string, caret?: number, next = shiftMentions(draftValue.current, text, mentionsRef.current, caret)) {
        setDraft(text);
        draftValue.current = text;
        replaceMentions(next);
        requestId.current = null;
        void save(text, next);
    }
    const [files, setFiles] = useState<StagedFile[]>([]);
    const [mediaBusy, setMediaBusy] = useState(false);
    const [selectedSticker, setSelectedSticker] = useState<Message | null>(null);
    const albumRequest = useRef<{ key: string; id: string } | null>(null);
    const requestId = useRef<{
        id: string;
        body: string;
    } | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [outbox, setOutbox] = useState<OutboxItem[]>([]);
    const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
    const [operations, setOperations] = useState<RichOperation[]>([]);
    const [quote, setQuote] = useState<{
        message: Message;
        edit: boolean;
    } | null>(null);
    useEffect(() => {
        if (conversation.fixture) return;
        let active = true;
        void richApi
            .capabilities(conversation.id)
            .then((value) => {
                if (active) setCapabilities(value);
            })
            .catch(() => { });
        return () => {
            active = false;
        };
    }, [conversation.id, conversation.fixture]);
    const action = useCallback(async (operation: Action, targetId: string, body = "") => {
        await richApi.queue(conversation.id, operation, targetId, body);
        const rows = await richApi.operations(conversation.id);
        setOperations(current => retainData(current, rows));
    }, [conversation.id]);
    const hasContent = !!(draft.trim() || files.length || selectedSticker);
    const quickSymbol = quickEmoji ?? "👍";
    async function send(quick = false) {
        if (
            !canSend ||
            !ready ||
            mediaBusy ||
            sendingLock.current ||
            (quick ? hasContent || !!quote?.edit : !hasContent)
        )
            return;
        if ((files.length || selectedSticker) && quote?.edit) {
            onError("Hoàn tất chỉnh sửa tin nhắn trước khi gửi tệp hoặc nhãn dán.");
            return;
        }
        const selectedMentions = mentionsRef.current;
        if (selectedMentions.length && quote) {
            onError("Bỏ trích dẫn để gửi tin nhắn có mention.");
            return;
        }
        follow();
        sendingLock.current = true;
        setSubmitting(true);
        const body = quick ? quickSymbol : draft;
        if (body.trim() && (!requestId.current || requestId.current.body !== body))
            requestId.current = { id: crypto.randomUUID(), body };
        const textRequestId = requestId.current?.id;
        try {
            if (files.length) {
                if (!capabilities?.media) throw Error("Hội thoại chưa hỗ trợ gửi tệp.");
                const pending = [...files];
                if (
                    capabilities.album &&
                    pending.length >= 2 &&
                    pending.every(
                        (file) => file.kind === "image" && file.mime !== "image/gif",
                    )
                ) {
                    const key = pending.map((file) => file.id).join(",");
                    if (albumRequest.current?.key !== key)
                        albumRequest.current = { key, id: crypto.randomUUID() };
                    await richApi.album(
                        conversation.id,
                        pending,
                        albumRequest.current.id,
                    );
                    setFiles((current) =>
                        current.filter(
                            (file) => !pending.some((sent) => sent.id === file.id),
                        ),
                    );
                    albumRequest.current = null;
                } else
                    for (const file of pending) {
                        await richApi.queue(
                            conversation.id,
                            "media",
                            null,
                            "",
                            file,
                            file.id,
                        );
                        setFiles((current) =>
                            current.filter((item) => item.id !== file.id),
                        );
                    }
            }
            if (selectedSticker) {
                await richApi.queue(
                    conversation.id,
                    "sticker",
                    selectedSticker.id,
                    "",
                    undefined,
                    selectedStickerRequest.current!,
                );
                setSelectedSticker(null);
                selectedStickerRequest.current = null;
            }
            if (body.trim()) {
                if (quote) {
                    await richApi.queue(
                        conversation.id,
                        quote.edit ? "edit" : "reply",
                        quote.message.id,
                        body,
                        undefined,
                        textRequestId!,
                    );
                    setQuote(null);
                } else if (selectedMentions.length) {
                    await api.queueText(conversation.id, body, textRequestId!, selectedMentions);
                } else await api.queueText(conversation.id, body, textRequestId!);
                if (requestId.current?.id === textRequestId) requestId.current = null;
                if (!quick && draftValue.current === body && mentionsRef.current === selectedMentions) {
                    setDraft("");
                    draftValue.current = "";
                    replaceMentions([]);
                }
                if (!quick) await save(draftValue.current, mentionsRef.current);
            }
            await Promise.all([
                api.outbox(conversation.id).then(setOutbox),
                richApi.operations(conversation.id).then(setOperations),
            ]);
        } catch (e) {
            onError(errorText(e));
        } finally {
            sendingLock.current = false;
            setSubmitting(false);
        }
    }
    const quoteMessage = useCallback((row: Message, edit = false) => {
        setQuote({ message: row, edit });
        requestId.current = null;
        if (edit) { setDraft(row.body); draftValue.current = row.body; replaceMentions([]); }
        document.getElementById("draft")?.focus();
    }, []);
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
        [ready, setReady] = useState(false),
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
        enabled: !conversation.fixture,
        query,
        onError,
    });
    useEffect(() => {
        let active = true;
        const request = Promise.all([
            api.messages(conversation.id),
            mentionGroup
                ? api.mentionDraft(conversation.id)
                : api.draft(conversation.id).then((body) => ({ body, mentions: [] })),
        ]);
        request
            .then(([rows, { body: text, mentions: savedMentions }]) => {
                if (active) {
                    setMessages([...rows]);
                    setDraft(text);
                    draftValue.current = text;
                    replaceMentions(savedMentions);
                    setReady(true);
                }
            })
            .catch((e) => {
                if (active) onError(errorText(e));
            });
        return () => {
            active = false;
        };
    }, [conversation.id, mentionGroup, onError]);
    useEffect(() => {
        if (conversation.fixture || !ready) return;
        let active = true;
        const stop = watchDatabase(async () => {
            const [rows, pending, richPending] = await Promise.allSettled([
                api.messages(conversation.id),
                api.outbox(conversation.id),
                richApi.operations(conversation.id),
            ]);
            if (!active) return;
            if (rows.status === "fulfilled")
                setMessages((current) => mergeMessages(current, rows.value));
            if (pending.status === "fulfilled")
                setOutbox((current) => retainData(current, pending.value));
            if (richPending.status === "fulfilled")
                setOperations((current) => retainData(current, richPending.value));
            return [rows, pending, richPending].some((result) => result.status === "rejected");
        });
        return () => { active = false; stop(); };
    }, [conversation.id, conversation.fixture, ready]);
    useEffect(() => {
        if (!messengerConversation || !canSend) return;
        function refreshRecentMessages() {
            if (document.visibilityState === "visible") {
                void api.refreshRecentMessengerMessages(conversation.id).catch(() => { });
            }
        }
        refreshRecentMessages();
        const timer = setInterval(refreshRecentMessages, 5000);
        document.addEventListener("visibilitychange", refreshRecentMessages);
        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", refreshRecentMessages);
        };
    }, [conversation.id, messengerConversation, canSend]);
    async function save(body: string, selected: Mention[] = []) {
        try {
            if (selected.length) await api.saveDraft(conversation.id, body, selected);
            else await api.saveDraft(conversation.id, body);
        } catch (e) {
            onError(errorText(e));
        }
    }
    const selectedStickerRequest = useRef<string | null>(null);
    const visible = messages.filter((message) =>
        message.body
            .toLocaleLowerCase("vi")
            .includes(query.toLocaleLowerCase("vi")),
    );
    return (
        <section
            aria-label={`Hội thoại ${conversation.title}`}
            className="conversation-pane flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--surface)]"
        >
            <header className="flex shrink-0 items-center justify-between gap-3 px-4 py-2 max-[1100px]:px-4">
                <Avatar
                    name={conversation.title}
                    platform={conversation.platform}
                    size="small"
                    conversationId={conversation.fixture ? undefined : conversation.id}
                />
                <div className="min-w-0 flex-1">
                    <h1 className="truncate text-[29px] leading-normal font-semibold tracking-[-1px] max-[1100px]:text-xl">
                        <EmojiText text={conversation.title} />
                    </h1>
                </div>
                <div className="flex shrink-0 items-center gap-1 text-[var(--conversation-action,var(--ink-muted))]">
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
                        className={`rounded-full p-2 hover:bg-[var(--selected)] ${infoOpen ? "text-[var(--conversation-action,var(--brand))]" : ""}`}
                    >
                        <MoreVertical size={21} />
                    </button>
                </div>
            </header>
            {loadingOlder || historyNotice ? (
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
                className="isolate min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-5 max-[1100px]:px-4"
            >
                <div className={"mb-4 flex justify-center"}>
                    <span className="rounded-full bg-[var(--selected)] px-3 py-1 text-[9px] font-medium tracking-wide text-[var(--ink-subtle)]">
                        {"PHẦN LỊCH SỬ ĐÃ TẢI"}
                    </span>
                </div>
                <div ref={setContent} className="mx-auto flex w-full flex-col">
                    {visible.map((message, index) => {
                        const previous =
                            !query &&
                            joinsMessages(visible[index - 1], message, conversation.kind);
                        const next =
                            !query &&
                            joinsMessages(message, visible[index + 1], conversation.kind);
                        const position = bubblePosition(previous, next);
                        return <TimelineRow key={message.id} message={message} first={index === 0} previous={previous} next={next}
                            position={position} showDate={index === 0 || messageDay(visible[index - 1].sourceTime) !== messageDay(message.sourceTime)}
                            conversationId={conversation.id} title={conversation.title} kind={conversation.kind}
                            fixture={conversation.fixture} platform={conversation.platform} capabilities={canSend ? capabilities : null}
                            action={action} onError={onError} quoteMessage={quoteMessage} />;
                    })}
                    {outbox
                        .filter((item) => !item.echoed)
                        .map((item, index, pending) => (
                            <Fragment key={item.id}>
                                {messageDay(item.createdAt ?? 0) !==
                                    messageDay(
                                        index > 0
                                            ? (pending[index - 1].createdAt ?? 0)
                                            : (visible.at(-1)?.sourceTime ?? -1),
                                    ) ||
                                    (index === 0 && !visible.length) ? (
                                    <MessageDateSeparator time={item.createdAt ?? 0} />
                                ) : null}
                                <OutboxMessage
                                    item={item}
                                    group={conversation.kind === "group"}
                                    onAction={async (action) => {
                                        try {
                                            await api.updateOutbox(conversation.id, item.id, action);
                                            setOutbox(await api.outbox(conversation.id));
                                        } catch (error) {
                                            onError(errorText(error));
                                        }
                                    }}
                                />
                            </Fragment>
                        ))}
                    {!visible.length && ready ? (
                        <p className="py-10 text-center text-xs text-[var(--ink-muted)]">
                            {query
                                ? "Không có tin khớp từ khóa."
                                : "Chưa có tin nhắn trong phần lịch sử này."}
                        </p>
                    ) : null}
                    {null}
                </div>
            </div>
            <div className="flex shrink-0 items-end gap-2 px-6 pb-2 pt-3 max-[1100px]:px-3">
                <div className="conversation-composer min-w-0 flex-1 rounded-[18px] px-3 py-1">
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
                    {quote ? (
                        <div className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--selected)] p-3 text-sm">
                            <span className="min-w-0 flex-1 truncate">
                                {quote.edit ? "Sửa tin" : "Trả lời"}:{" "}
                                <EmojiText text={quote.message.body} />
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
                    {selectedSticker ? (
                        <div className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--surface)] p-2">
                            {selectedSticker.rich?.attachments[0]?.fileId ? (
                                <img
                                    src={mediaThumbnailURL(
                                        selectedSticker.rich.attachments[0].fileId,
                                        selectedSticker.rich.attachments[0].id,
                                    )}
                                    decoding="async"
                                    alt="Nhãn dán chờ gửi"
                                    className="size-14 object-contain"
                                />
                            ) : (
                                <Sticker size={28} />
                            )}
                            <span className="text-xs">Nhãn dán chờ gửi</span>
                            <button
                                type="button"
                                aria-label="Bỏ nhãn dán"
                                disabled={submitting}
                                onClick={() => setSelectedSticker(null)}
                                className="grid size-8 place-items-center rounded-lg hover:bg-[var(--selected)]"
                            >
                                <X size={16} />
                            </button>
                        </div>
                    ) : null}
                    <div className="min-w-0">
                        {!conversation.fixture ? (
                            <MediaComposer
                                key={conversation.id}
                                files={files}
                                onFilesChange={setFiles}
                                onBusyChange={setMediaBusy}
                                disabled={
                                    !canSend ||
                                    !capabilities?.media ||
                                    submitting ||
                                    !!quote?.edit
                                }
                                onError={onError}
                            >
                                {!conversation.fixture ? (
                                    <div className="flex items-center gap-1 text-xs text-[var(--ink)]">
                                        <ExpressionPicker
                                            key={conversation.id}
                                            disabled={!ready || submitting}
                                            gifDisabled={
                                                !canSend ||
                                                !capabilities?.media ||
                                                submitting ||
                                                mediaBusy ||
                                                !!quote?.edit ||
                                                files.length >= 10
                                            }
                                            onGifSend={async (file, signal) => {
                                                signal.throwIfAborted();
                                                if (files.length >= 10)
                                                    throw Error("Chỉ có thể đính kèm tối đa 10 tệp.");
                                                setFiles((current) =>
                                                    [...current, file].slice(0, 10),
                                                );
                                            }}
                                            gifAddToComposer
                                            onSelect={(emoji) => {
                                                const text = (draft + emoji).slice(0, 8000);
                                                updateDraft(text);
                                            }}
                                        />
                                        {capabilities?.sticker ? (
                                            <details className="relative">
                                                <summary
                                                    aria-label="Nhãn dán đã nhận"
                                                    title="Nhãn dán"
                                                    className="grid size-9 cursor-pointer place-items-center rounded-xl text-[var(--conversation-action,var(--ink-muted))] hover:bg-[var(--selected)]"
                                                >
                                                    <Ticket size={19} />
                                                </summary>
                                                <div className="absolute bottom-full left-0 z-20 mb-2 flex max-h-48 w-72 flex-wrap gap-2 overflow-y-auto rounded-2xl bg-[var(--surface)] p-3 shadow-xl">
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
                                                                disabled={!canSend || submitting}
                                                                aria-label="Chọn nhãn dán đã nhận"
                                                                className="grid min-h-12 min-w-12 place-items-center rounded-lg bg-[var(--surface)] p-2 disabled:opacity-40"
                                                                onClick={(event) => {
                                                                    setSelectedSticker(m);
                                                                    selectedStickerRequest.current =
                                                                        crypto.randomUUID();
                                                                    event.currentTarget
                                                                        .closest("details")
                                                                        ?.removeAttribute("open");
                                                                }}
                                                            >
                                                                {m.rich?.attachments[0]?.fileId ? (
                                                                    <img
                                                                        className="size-12 object-contain"
                                                                        src={mediaThumbnailURL(
                                                                            m.rich.attachments[0].fileId,
                                                                            m.rich.attachments[0].id,
                                                                        )}
                                                                        alt="Nhãn dán"
                                                                        loading="lazy"
                                                                        decoding="async"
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
                                                            Chưa có nhãn dán trong phần lịch sử đã tải. Nhận
                                                            hoặc tải lại lịch sử để chọn.
                                                        </p>
                                                    ) : null}
                                                </div>
                                            </details>
                                        ) : null}
                                    </div>
                                ) : null}
                            </MediaComposer>
                        ) : null}
                    </div>
                    <ComposerInput
                        value={draft}
                        disabled={!ready}
                        mentionGroup={mentionGroup && !quote && (conversation.platform === "zalo" || (capabilities?.mentionMode && capabilities.mentionMode !== "none")) ? conversation.id : undefined}
                        mentionEveryone={conversation.platform === "zalo" || capabilities?.mentionMode === "full"}
                        mentions={mentions}
                        onMention={(text, start, end, mention) => {
                            const delta = text.length - draft.length;
                            const remaining = mentions.filter((row) => row.pos + row.len <= start || row.pos >= end)
                                .map((row) => row.pos >= end ? { ...row, pos: row.pos + delta } : row);
                            updateDraft(text, undefined, [...remaining, mention].sort((a, b) => a.pos - b.pos));
                        }}
                        onChange={updateDraft}
                        onSend={() => void send()}
                    />
                </div>
                <button
                    type="button"
                    disabled={!canSend || !ready || submitting || mediaBusy || (!hasContent && !!quote?.edit)}
                    aria-label={hasContent ? "Gửi" : `Gửi nhanh ${quickSymbol}`}
                    title={hasContent ? "Gửi · Enter" : `Gửi nhanh ${quickSymbol}`}
                    onClick={() => void send(!hasContent)}
                    data-compose-content={hasContent ? "" : undefined}
                    className={`conversation-send mb-1 grid size-11 shrink-0 place-items-center rounded-xl disabled:opacity-40 ${hasContent ? "bg-[var(--brand)] text-[var(--on-brand)] hover:brightness-95" : "text-[var(--conversation-action,var(--brand))] hover:bg-[var(--selected)]"}`}
                >
                    {hasContent ? <Send size={22} aria-hidden="true" /> : quickEmojiImage ? (
                        <img src={quickEmojiImage} alt="" className="size-7 object-contain" />
                    ) : quickEmoji ? (
                        <span aria-hidden="true" className="text-[25px] leading-none"><EmojiText text={quickEmoji} /></span>
                    ) : <ThumbsUp size={23} aria-hidden="true" />}
                </button>
            </div>
        </section>
    );
});

type LinkPreview = NonNullable<NonNullable<Message["rich"]>["linkPreviews"]>[number];

function OutboxMessage({
    item,
    group,
    onAction,
}: {
    item: OutboxItem;
    group: boolean;
    onAction: (action: "retry" | "delete") => Promise<void>;
}) {
    const trigger = useRef<HTMLButtonElement>(null);
    const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
    const [busy, setBusy] = useState(false);
    const close = useCallback(() => setMenu(null), []);
    const manageable = item.state === "failed" || item.state === "unknown";
    const menuItem =
        "block min-h-11 w-full rounded-xl px-3 text-left text-sm hover:bg-[var(--selected)]";

    async function run(action: "retry" | "delete") {
        setBusy(true);
        close();
        try {
            await onAction(action);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div
            className="mt-3 flex items-center justify-end gap-1 [&>article]:ml-0 [&>article]:min-w-0"
            onContextMenu={
                manageable && !busy ? (event) => {
                    event.preventDefault();
                    trigger.current?.focus({ preventScroll: true });
                    setMenu({ x: event.clientX, y: event.clientY });
                } : undefined
            }
        >
            {manageable ? (
                <button
                    ref={trigger}
                    type="button"
                    aria-label="Thao tác tin nhắn chưa gửi"
                    title="Thao tác tin nhắn chưa gửi"
                    aria-haspopup="menu"
                    aria-expanded={menu !== null}
                    aria-disabled={busy}
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--selected)] aria-disabled:opacity-40"
                    onClick={(event) => {
                        if (busy) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        setMenu({ x: rect.left, y: rect.bottom });
                    }}
                >
                    <MoreVertical size={18} aria-hidden="true" />
                </button>
            ) : null}
            <MessageBubble
                group={group}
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
            {manageable && menu ? (
                <MessageContextMenu x={menu.x} y={menu.y} onClose={close}>
                    {item.state === "failed" && item.providerId === null ? (
                        <button
                            type="button"
                            role="menuitem"
                            className={menuItem}
                            onClick={() => void run("retry")}
                        >
                            Gửi lại
                        </button>
                    ) : null}
                    <button
                        type="button"
                        role="menuitem"
                        className={`${menuItem} text-[var(--danger)]`}
                        onClick={() => void run("delete")}
                    >
                        Xóa
                    </button>
                </MessageContextMenu>
            ) : null}
        </div>
    );
}

function MessageLinkThumbnail({
    preview,
    conversationId,
    onOpen,
}: {
    preview: LinkPreview;
    conversationId: string;
    onOpen: () => void;
}) {
    const image = preview.thumbnail;
    const visibleRef = useVisibleMedia(conversationId, image?.id ?? "", image?.state === "pending", true);
    const src = image?.state === "ready" && image.fileId
        ? mediaThumbnailURL(image.fileId, image.id)
        : undefined;
    const [failedSrc, setFailedSrc] = useState<string>();
    if (image?.state === "pending") {
        return <span ref={visibleRef} aria-hidden="true" className="absolute size-px" />;
    }
    if (!src || src === failedSrc) return null;
    return (
        <button
            type="button"
            title={preview.url}
            aria-label="Mở liên kết từ ảnh xem trước"
            onClick={onOpen}
            className="mt-2 block w-52 max-w-full overflow-hidden rounded-lg hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
        >
            <img
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
                className="block max-h-36 w-full object-contain"
                onError={() => setFailedSrc(src)}
            />
        </button>
    );
}

const TimelineRow = memo(function TimelineRow({
    message,
    first,
    previous,
    next,
    position,
    showDate,
    conversationId,
    title,
    kind,
    fixture,
    platform,
    capabilities,
    action,
    onError,
    quoteMessage,
}: {
    message: Message;
    first: boolean;
    previous: boolean;
    next: boolean;
    position: ReturnType<typeof bubblePosition>;
    showDate: boolean;
    conversationId: string;
    title: string;
    kind: string;
    fixture: boolean;
    platform: Conversation["platform"];
    capabilities: Capabilities | null;
    action: (
        operation: Action,
        targetId: string,
        body?: string,
    ) => Promise<void>;
    onError: (message: string) => void;
    quoteMessage: (row: Message, edit?: boolean) => void;
}) {
    const sender =
        message.senderName || (kind === "user" ? title : "Người gửi chưa rõ");
    const notice = !message.rich?.recalled && ["system", "call"].includes(message.contentType);
    const openLink = (index: number) =>
        void richApi.openMessageLink(message.id, index).catch((error) => onError(errorText(error)));
    return (
        <Fragment key={message.id}>
            {showDate ? (
                <MessageDateSeparator time={message.sourceTime} />
            ) : null}
            {notice ? (
                <div id={`message-${message.id}`} className="mx-auto my-3 flex w-fit max-w-[90%] items-center gap-2 rounded-xl bg-[var(--surface)] px-3 py-2 text-center text-xs text-[var(--ink-muted)]">
                    {message.contentType === "call" ? <Phone size={15} className="shrink-0" aria-hidden="true" /> : null}
                    <span className="min-w-0 break-words"><EmojiText text={message.contentType === "call" ? callMessageBody(message, kind, title) : message.body} /></span>
                    <time className="shrink-0 text-[10px]" title="Giờ ghi nhận" dateTime={new Date(message.sourceTime).toISOString()}>
                        {new Date(message.sourceTime).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
                    </time>
                </div>
            ) : (
                <div
                    id={`message-${message.id}`}
                    data-message-group-position={position}
                    className={`flex items-end gap-2.5 ${first ? "" : previous ? "mt-[3px]" : "mt-3"} ${message.selfSent ? "flex-row-reverse" : ""}`}
                >
                    {!message.selfSent ? (
                        next ? (
                            <div className={"w-8 shrink-0"} />
                        ) : (
                            <Avatar
                                name={sender}
                                platform={platform}
                                conversationId={
                                    fixture ? undefined : conversationId
                                }
                                messageId={message.id}
                                senderKey={message.senderKey ?? undefined}
                                size={"bubble"}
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
                                <EmojiText text={sender} />
                            </p>
                        ) : null}
                        <MessageBubble
                            message={message}
                            group={kind === "group"}
                            position={position}
                            onOpenLink={fixture ? undefined : openLink}
                        >
                            {!fixture && !message.rich?.recalled && message.rich?.linkPreviews?.map((preview, index) => preview.thumbnail ? (
                                <MessageLinkThumbnail
                                    key={preview.url}
                                    preview={preview}
                                    conversationId={conversationId}
                                    onOpen={() => openLink(index)}
                                />
                            ) : null)}
                            {!fixture ? (
                                <RichMessage
                                    platform={platform}
                                    conversationId={conversationId}
                                    message={message}
                                    capabilities={capabilities}
                                    onAction={action}
                                    onError={onError}
                                    onQuote={quoteMessage}
                                />
                            ) : null}
                        </MessageBubble>
                    </div>
                </div>
            )}
        </Fragment>
    );
});
