import { useState, useRef, useEffect, useCallback } from "react";
import type { Message } from "../contracts";
import {
    richApi,
    saveMessageAttachment,
    type Action,
    type Capabilities,
} from "../rich-api";
import { AttachmentCard } from "./AttachmentCard";
import { Emoji, EmojiText } from "./Emoji";
import { EmojiPicker } from "./EmojiPicker";
import { findEmoji } from "../emoji";
import { isStandaloneMedia, messageBody } from "../message-presentation";
import { MessageContextMenu } from "./MessageContextMenu";
import { errorText } from "../api";
import { ChatBubbles, Download, FolderOpen, Remove, Sticker } from "../icons";
const quick = ["👍", "❤️", "😂", "😮", "😢", "😡"];
const extra = [
    "😘",
    "🥲",
    "🌹",
    "💔",
    "👎",
    "😍",
    "😕",
    "😉",
    "☀️",
    "🎂",
    "💣",
    "👌",
    "✌️",
    "🙏",
    "👊",
    "🤟",
    "😎",
    "👋",
    "😴",
    "👏",
    "🤐",
    "🍺",
];
const item =
    "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--selected)] disabled:cursor-not-allowed disabled:opacity-40";
export function RichMessage({
    message,
    capabilities,
    onAction,
    onError,
    onQuote,
    platform = "messenger",
    conversationId,
}: {
    message: Message;
    capabilities: Capabilities | null;
    onAction: (action: Action, target: string, body?: string) => Promise<void>;
    onError: (error: string) => void;
    onQuote: (message: Message, edit?: boolean) => void;
    platform?: string;
    conversationId?: string;
}) {
    const [busy, setBusy] = useState(false),
        [confirming, setConfirming] = useState(false),
        [picker, setPicker] = useState(false),
        [count, setCount] = useState(1),
        [custom, setCustom] = useState("");
    const [position, setPosition] = useState<{
        x: number;
        y: number;
        attachment?: string;
    } | null>(null);
    const root = useRef<HTMLDivElement>(null),
        rich = message.rich;
    const actionLock = useRef(false);
    const close = useCallback(() => {
        setPosition(null);
        setPicker(false);
        setConfirming(false);
    }, []);
    useEffect(() => {
        const node = root.current?.closest("article") ?? root.current;
        if (!node || !rich || rich.recalled) return;
        const open = (e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setPosition({
                x: e.clientX,
                y: e.clientY,
                attachment:
                    (e.target as HTMLElement)
                        .closest("[data-attachment-id]")
                        ?.getAttribute("data-attachment-id") ?? undefined,
            });
            setPicker(false);
            setConfirming(false);
        };
        const keyboard = (e: KeyboardEvent) => {
            if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
                e.preventDefault();
                const r = node.getBoundingClientRect();
                setPosition({ x: r.left + 20, y: r.top + 20 });
            }
        };
        const oldTab = node.getAttribute("tabindex");
        node.tabIndex = 0;
        node.addEventListener("contextmenu", open);
        node.addEventListener("keydown", keyboard);
        return () => {
            node.removeEventListener("contextmenu", open);
            node.removeEventListener("keydown", keyboard);
            if (oldTab === null) node.removeAttribute("tabindex");
            else node.setAttribute("tabindex", oldTab);
        };
    }, [rich]);
    if (!rich) return null;
    const canReact = !!capabilities?.reaction && rich.contextAvailable;
    async function execute(task: () => Promise<void>, keepOpen = false) {
        if (actionLock.current) return;
        actionLock.current = true;
        setBusy(true);
        try {
            await task();
            if (!keepOpen) close();
        } catch (e) {
            onError(errorText(e));
        } finally {
            actionLock.current = false;
            setBusy(false);
        }
    }
    function react(emoji: string, add = false) {
        const mine = rich!.reactions.some((r) => r.emoji === emoji && r.mine);
        const body =
            platform === "zalo"
                ? JSON.stringify({
                    emoji,
                    count: add ? count : 1,
                    remove: mine && !add,
                })
                : mine && !add
                    ? ""
                    : emoji;
        void execute(
            () => onAction("reaction", message.id, body),
            platform === "zalo",
        );
    }
    const files = position?.attachment
        ? rich.attachments.filter((f) => f.id === position.attachment)
        : rich.attachments;
    const emojiButton = (emoji: string) => {
        const selected = rich.reactions.find((r) => r.emoji === emoji && r.mine);
        return (
            <button
                key={emoji}
                role="menuitemcheckbox"
                aria-checked={!!selected}
                aria-label={selected ? `Gỡ ${emoji}` : `Thả ${emoji}`}
                title={
                    selected
                        ? `Gỡ ${emoji} · ${selected.myCount ?? 1} lần`
                        : `Thả ${emoji}`
                }
                disabled={busy || !canReact}
                onClick={() => react(emoji)}
                className={`grid size-8 shrink-0 place-items-center rounded-xl text-lg hover:bg-[var(--selected)] disabled:opacity-40 ${selected ? "bg-[var(--brand-soft)] ring-2 ring-[var(--brand)]" : ""}`}
            >
                <Emoji value={emoji} />
            </button>
        );
    };
    return (
        <div
            ref={root}
            className={
                rich.replyText ||
                    rich.attachments.length ||
                    rich.edited ||
                    rich.reactions.length
                    ? `${messageBody(message).trim() ? "mt-2 " : ""}space-y-2 ${isStandaloneMedia(message) ? "rounded-[inherit]" : ""}`
                    : ""
            }
        >
            {rich.recalled ? (
                <p className="text-xs italic">Tin nhắn đã được thu hồi</p>
            ) : (
                <>
                    {rich.replyText ? (
                        <button
                            className="block max-w-full truncate rounded-lg bg-[var(--selected)] px-2.5 py-1 text-left text-xs text-[var(--ink)]"
                            onClick={() =>
                                rich.replyTo &&
                                document
                                    .getElementById(`message-${rich.replyTo}`)
                                    ?.scrollIntoView({ block: "center", behavior: "smooth" })
                            }
                            title={rich.replyText}
                        >
                            ↳ <EmojiText text={rich.replyText} />
                        </button>
                    ) : null}
                    {rich.attachments.map((file) => (
                        <AttachmentCard
                            key={file.id}
                            file={file}
                            conversationId={conversationId}
                            compact
                            inheritBubbleRadius={isStandaloneMedia(message)}
                            download={() => onAction("download", file.id)}
                        />
                    ))}
                    {rich.edited ? (
                        <p className="text-[11px] italic">Đã chỉnh sửa</p>
                    ) : null}
                    {rich.reactions.length ? (
                        <div
                            className="absolute -bottom-3 right-0 z-10 flex flex-wrap gap-1.5"
                            aria-label="Cảm xúc của tin nhắn"
                        >
                            {rich.reactions.map((r) => (
                                <span
                                    key={r.emoji}
                                    className="inline-flex items-center rounded-full bg-[var(--surface)] text-[var(--ink)]"
                                >
                                    <button
                                        disabled={busy || !canReact}
                                        aria-pressed={r.mine}
                                        title={r.people.join(", ") || "Chưa có thông tin người thả"}
                                        onClick={() => react(r.emoji)}
                                        className={`flex items-center rounded-full px-1 pr-1.5 text-xs ${r.mine ? "ring-1 ring-[var(--brand)]" : ""}`}
                                    >
                                        <span className="text-xs">
                                            <Emoji value={r.emoji} />
                                        </span>{" "}
                                        {r.count}
                                    </button>
                                    {platform === "zalo" && canReact ? (
                                        <button
                                            aria-label={`Thêm một ${r.emoji}`}
                                            title="Thả thêm một lần"
                                            disabled={busy}
                                            className="min-h-2 rounded-full px-1.5 text-xs hover:bg-[var(--selected)]"
                                            onClick={() =>
                                                void execute(
                                                    () =>
                                                        onAction(
                                                            "reaction",
                                                            message.id,
                                                            JSON.stringify({
                                                                emoji: r.emoji,
                                                                count: 1,
                                                                remove: false,
                                                            }),
                                                        ),
                                                    true,
                                                )
                                            }
                                        >
                                            +1
                                        </button>
                                    ) : null}
                                </span>
                            ))}
                        </div>
                    ) : null}
                </>
            )}
            {position && !rich.recalled ? (
                <MessageContextMenu x={position.x} y={position.y} onClose={close}>
                    <div
                        role="group"
                        aria-label="Cảm xúc nhanh"
                        className="flex items-center justify-between gap-0.5 p-1"
                    >
                        {quick.map(emojiButton)}
                        <button
                            role="menuitem"
                            disabled={!canReact || busy}
                            aria-label="Chọn cảm xúc khác"
                            aria-expanded={picker}
                            className="grid size-8 place-items-center rounded-xl hover:bg-[var(--selected)] disabled:opacity-40"
                            onClick={() => setPicker(!picker)}
                        >
                            <Sticker size={17} />
                        </button>
                    </div>
                    {picker ? (
                        <div
                            role="group"
                            aria-label="Chọn cảm xúc"
                            className="my-2 rounded-xl bg-[var(--selected)] p-2"
                        >
                            {platform === "zalo" ? (
                                <div className="grid grid-cols-6 gap-1">
                                    {extra.map(emojiButton)}
                                </div>
                            ) : (
                                <EmojiPicker
                                    reaction
                                    disabled={busy || !canReact}
                                    onSelect={(emoji) => react(emoji)}
                                />
                            )}
                            {platform !== "zalo" ? (
                                <form
                                    className="mt-2 flex gap-2"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (findEmoji(custom.trim())) react(custom.trim());
                                    }}
                                >
                                    <input
                                        aria-label="Cảm xúc tùy chọn"
                                        maxLength={32}
                                        value={custom}
                                        onChange={(e) => setCustom(e.target.value)}
                                        placeholder="Dán emoji khác"
                                        className="min-h-10 min-w-0 flex-1 rounded-lg bg-[var(--surface)] px-2 text-sm"
                                    />
                                    <button
                                        role="menuitem"
                                        disabled={busy || !canReact || !findEmoji(custom.trim())}
                                        className="rounded-lg px-3 text-sm hover:bg-[var(--brand-soft)]"
                                    >
                                        Thả
                                    </button>
                                </form>
                            ) : null}
                        </div>
                    ) : null}
                    {platform === "zalo" && canReact ? (
                        <div
                            role="group"
                            aria-label="Thả nhiều cảm xúc Zalo"
                            className="mb-2 px-2"
                        >
                            <label className="flex items-center justify-between text-xs">
                                Số lần thả thêm
                                <select
                                    aria-label="Số lần thả cảm xúc"
                                    value={count}
                                    onChange={(e) => setCount(Number(e.target.value))}
                                    className="min-h-8 rounded-lg bg-[var(--surface)] px-2"
                                >
                                    {[1, 2, 3, 5, 10, 20].map((n) => (
                                        <option key={n} value={n}>
                                            {n} lần
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <div className="flex flex-wrap gap-1">
                                {[
                                    ...new Set([
                                        ...quick,
                                        ...rich.reactions.filter((r) => r.mine).map((r) => r.emoji),
                                    ]),
                                ].map((emoji) => (
                                    <button
                                        role="menuitem"
                                        key={emoji}
                                        disabled={busy}
                                        aria-label={`Thả thêm ${count} ${emoji}`}
                                        onClick={() => react(emoji, true)}
                                        className="min-h-8 rounded-lg px-2 text-sm hover:bg-[var(--selected)]"
                                    >
                                        <Emoji value={emoji} /> +{count}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : null}
                    <div className="my-1 h-px bg-[var(--divider)]" />
                    <button
                        role="menuitem"
                        className={item}
                        disabled={busy || !capabilities?.reply || !rich.contextAvailable}
                        onClick={() => {
                            onQuote(message);
                            close();
                        }}
                    >
                        <ChatBubbles size={18} />
                        Trả lời tin nhắn
                    </button>
                    {files.map((file) => (
                        <div key={file.id} role="group" aria-label={file.name}>
                            {files.length > 1 ? (
                                <p className="max-w-full truncate px-3 pt-2 text-xs text-[var(--ink-muted)]">
                                    {file.name}
                                </p>
                            ) : null}
                            <button
                                role="menuitem"
                                className={item}
                                disabled={
                                    busy || (file.state !== "ready" && !capabilities?.media)
                                }
                                onClick={() =>
                                    void execute(() =>
                                        saveMessageAttachment(file, () =>
                                            onAction("download", file.id),
                                        ),
                                    )
                                }
                            >
                                <Download size={18} />
                                Tải về
                            </button>
                            <button
                                role="menuitem"
                                className={item}
                                disabled={busy || file.state !== "ready"}
                                onClick={() => void execute(() => richApi.reveal(file.id))}
                            >
                                <FolderOpen size={18} />
                                Hiển thị trong thư mục
                            </button>
                        </div>
                    ))}
                    {capabilities?.edit &&
                        message.selfSent &&
                        message.contentType === "text" &&
                        rich.contextAvailable ? (
                        <button
                            role="menuitem"
                            className={item}
                            disabled={busy}
                            onClick={() => {
                                onQuote(message, true);
                                close();
                            }}
                        >
                            Sửa tin nhắn
                        </button>
                    ) : null}
                    {capabilities?.sticker &&
                        message.contentType === "sticker" &&
                        rich.contextAvailable ? (
                        <button
                            role="menuitem"
                            className={item}
                            disabled={busy}
                            onClick={() =>
                                void execute(() => onAction("sticker", message.id))
                            }
                        >
                            <Sticker size={18} />
                            Gửi lại nhãn dán
                        </button>
                    ) : null}
                    {message.selfSent ? (
                        <>
                            <div className="my-1 h-px bg-[var(--divider)]" />
                            <button
                                role="menuitem"
                                className={`${item} text-[var(--danger)]`}
                                disabled={
                                    busy || !capabilities?.recall || !rich.contextAvailable
                                }
                                onClick={() => setConfirming(true)}
                            >
                                <Remove size={18} />
                                Thu hồi tin nhắn
                            </button>
                        </>
                    ) : null}
                    {confirming ? (
                        <div
                            role="alert"
                            className="rounded-xl bg-[var(--brand-soft)] p-3 text-sm"
                        >
                            <p>Thu hồi tin này trên nền tảng?</p>
                            <div className="mt-2 flex gap-2">
                                <button
                                    role="menuitem"
                                    disabled={busy}
                                    className={item}
                                    onClick={() =>
                                        void execute(() => onAction("recall", message.id, ""))
                                    }
                                >
                                    Xác nhận thu hồi
                                </button>
                                <button
                                    role="menuitem"
                                    className={item}
                                    onClick={() => setConfirming(false)}
                                >
                                    Giữ lại
                                </button>
                            </div>
                        </div>
                    ) : null}
                    {busy ? (
                        <p
                            role="status"
                            className="px-3 py-2 text-xs text-[var(--ink-muted)]"
                        >
                            Đang xử lý…
                        </p>
                    ) : null}
                </MessageContextMenu>
            ) : null}
        </div>
    );
}
