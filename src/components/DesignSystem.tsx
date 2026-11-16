import { useAvatar } from "../avatar";
import { mediaURL } from "../rich-api";
import { MessageStatus } from "./MessageStatus";
import { EmojiText } from "./Emoji";
import { conversationPreview } from "../conversation-preview";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Fragment } from "react";
import { Sun, Moon, Monitor, Star } from "../icons";
import type { Conversation, Message } from "../contracts";
import type { BubblePosition } from "../message-grouping";
import { isStandaloneMedia, messageBody } from "../message-presentation";
import messengerLogo from "../assets/platforms/messenger.svg";
import zaloLogo from "../assets/platforms/zalo.svg";
export type ThemeChoice = "light" | "dark" | "system";
export function ThemeSwitcher({
    value,
    onChange,
}: {
    value: ThemeChoice;
    onChange: (value: ThemeChoice) => void;
}) {
    return (
        <div
            role="group"
            aria-label="Giao diện"
            className="flex items-center justify-center gap-0 rounded-full py-2"
        >
            {(
                [
                    { value: "light", label: "Nền sáng", Icon: Sun },
                    { value: "dark", label: "Nền tối", Icon: Moon },
                    { value: "system", label: "Theo hệ thống", Icon: Monitor },
                ] as const
            ).map(({ value: choice, label, Icon }) => (
                <button
                    key={choice}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={value === choice}
                    onClick={() => onChange(choice)}
                    className={`grid size-5.5 place-items-center rounded-full transition-colors ${value === choice ? "bg-[#dfdaf8] text-[#30294f]" : "text-[#b2afbb] hover:bg-white/10 hover:text-white"}`}
                >
                    <Icon size={14} />
                </button>
            ))}
        </div>
    );
}
export function GlassPanel({
    children,
    className = "",
    ...props
}: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            {...props}
            className={`border border-[var(--glass-border)] bg-[var(--glass)] backdrop-blur-xl ${className}`}
        >
            {children}
        </div>
    );
}
export function ActionButton({
    children,
    className = "",
    variant = "primary",
    ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "primary" | "secondary";
}) {
    return (
        <button
            type="button"
            {...props}
            className={`inline-flex items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-40 ${variant === "primary" ? "bg-[var(--brand)] text-[var(--on-brand)] hover:brightness-95" : "border border-[var(--divider)] bg-[var(--surface-raised)] text-[var(--ink-muted)] hover:bg-[var(--selected)]"} ${className}`}
        >
            {children}
        </button>
    );
}
export function Avatar({
    name,
    platform,
    size = "normal",
    conversationId,
    messageId,
    senderKey,
    contactId,
    lookupId,
}: {
    name: string;
    platform?: "messenger" | "zalo";
    size?: "small" | "normal" | "chat" | "bubble";
    conversationId?: string;
    messageId?: string;
    senderKey?: string;
    contactId?: string;
    lookupId?: string;
}) {
    const {
        ref: avatarRef,
        fileId: avatarFile,
        onError: avatarError,
        hint: avatarHint,
    } = useAvatar(conversationId, messageId, senderKey, true, contactId, lookupId);
    const initials = name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toLocaleUpperCase("vi");
    return (
        <div
            ref={avatarRef}
            title={avatarHint}
            aria-hidden="true"
            className={`grid relative shrink-0 place-items-center ${size === "bubble" ? "size-8 rounded-full text-[10px]" : "rounded-[11px]"} font-semibold tracking-tight ${size === "small" ? "size-11 text-[12px]" : size === "bubble" ? "" : "size-14 text-base"} ${platform === "zalo" ? "bg-[var(--zalo-surface)] text-[var(--zalo-ink)]" : "bg-[var(--messenger-surface)] text-[var(--messenger-ink)]"}`}
        >
            {avatarFile ? (
                <img
                    src={mediaURL(avatarFile)}
                    alt=""
                    onError={avatarError}
                    className="absolute inset-0 size-full rounded-[inherit] object-cover"
                    decoding="async"
                />
            ) : (
                initials || "U"
            )}
            {platform ? (
                <img
                    src={platform === "messenger" ? messengerLogo : zaloLogo}
                    alt=""
                    aria-hidden="true"
                    width={22}
                    height={22}
                    className="size-4 -bottom-0.5 absolute -right-1.5 shrink-0 object-contain"
                />
            ) : null}
        </div>
    );
}
export function ConversationRow({
    conversation: c,
    selected,
    onSelect,
    pinned = false,
    onPin,
}: {
    conversation: Conversation;
    selected: boolean;
    onSelect: () => void;
    pinned?: boolean;
    onPin?: () => void;
}) {
    return (
        <div
            className={`group relative flex items-center rounded-[12px] transition-colors duration-200 ${selected ? "bg-[var(--selected)]" : "hover:bg-[var(--brand-soft)]"}`}
        >
            <button
                aria-current={selected ? "true" : undefined}
                onClick={onSelect}
                className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-2.5 pr-1 text-left"
            >
                <Avatar
                    name={c.title}
                    conversationId={c.fixture ? undefined : c.id}
                    platform={c.platform}
                />

                <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between gap-2">
                        <strong className="truncate text-[14px] font-semibold text-[var(--ink)]">
                            <EmojiText text={c.title} />
                        </strong>
                        <time className="shrink-0 text-[11px] text-[var(--ink-subtle)]">
                            {new Date(c.updatedAt).toLocaleTimeString("vi-VN", {
                                hour: "2-digit",
                                minute: "2-digit",
                            })}
                        </time>
                    </div>
                    <div className="flex items-center gap-2">
                        <p
                            className={`min-w-0 flex-1 truncate text-[12px] ${selected ? "text-[var(--brand)]" : "text-[var(--ink-muted)]"}`}
                        >
                            <EmojiText text={conversationPreview(c)} />
                        </p>
                        {c.unread > 0 ? (
                            <span className="grid min-w-5 place-items-center rounded-full bg-[var(--signal)] px-1.5 py-0.5 text-[10px] text-white">
                                {c.unread}
                            </span>
                        ) : null}
                    </div>
                    <span className="mt-0.5 block text-[10px] text-[var(--ink-subtle)]">
                        {c.platform === "messenger" ? "Messenger" : "Zalo"}
                    </span>
                </div>
            </button>
            {onPin ? (
                <button
                    aria-label={`${pinned ? "Bỏ ghim" : "Ghim"} hội thoại ${c.title}`}
                    aria-pressed={pinned}
                    onClick={onPin}
                    title={pinned ? "Bỏ ghim" : "Ghim hội thoại"}
                    className={`mr-1.5 grid size-7 shrink-0 place-items-center rounded-lg text-[var(--brand)] hover:bg-[var(--brand-soft)] ${pinned ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
                >
                    <Star size={16} className={pinned ? "fill-[var(--brand)]" : ""} />
                </button>
            ) : null}
        </div>
    );
}
function MentionText({ message }: { message: Message }) {
    let previous = 0;
    const fragments = message.mentions?.map(({ pos, len, uid }) => {
        const plain = message.body.slice(previous, pos);
        previous = pos + len;
        const label = message.body.slice(pos, previous);
        const displayLabel = label === `@${uid}@msgr`
            ? `@${message.mentionNames?.[uid] ?? "Thành viên"}`
            : label;
        return (
            <Fragment key={pos}>
                <EmojiText text={plain} />
                <strong className="rounded bg-black/10 px-0.5 font-bold" title={uid === "-1" ? "Nhắc đến mọi người" : message.mentionNames?.[uid] ?? "Nhắc đến thành viên"}>
                    <EmojiText text={displayLabel} />
                </strong>
            </Fragment>
        );
    });
    return <>{fragments}<EmojiText text={message.body.slice(previous)} /></>;
}

export function MessageBubble({
    message,
    children,
    sender,
    status,
    group = false,
    position = "single",
}: {
    message: Message;
    children?: ReactNode;
    sender?: string;
    status?: string;
    group?: boolean;
    position?: BubblePosition;
}) {
    const body = children ? messageBody(message) : message.body;
    const standaloneMedia = !!children && isStandaloneMedia(message);
    return (
        <article
            data-bubble-position={position}
            title={new Date(message.sourceTime).toLocaleString("vi-VN")}
            className={`relative w-fit max-w-3/5 rounded-[18px] ${standaloneMedia ? "text-[var(--ink)]" : "px-4 py-2"} ${message.selfSent ? `ml-auto max-w-[min(100%,450px)] ${standaloneMedia ? "" : "bg-[var(--message-self)] text-white"}` : `max-w-[min(100%,430px)] ${standaloneMedia ? "" : "bg-[var(--brand-soft)] text-[var(--ink)]"}`} ${message.selfSent ? (position === "first" ? "rounded-br-[5px]" : position === "middle" ? "rounded-tr-[5px] rounded-br-[5px]" : position === "last" ? "rounded-tr-[5px]" : "") : position === "first" ? "rounded-bl-[5px]" : position === "middle" ? "rounded-tl-[5px] rounded-bl-[5px]" : position === "last" ? "rounded-tl-[5px]" : ""}`}
        >
            {sender ? (
                <p className="text-[13px] w-fit truncate font-bold text-[var(--ink)] mb-1.5">
                    <EmojiText text={sender} />
                </p>
            ) : null}
            {body || message.rich?.recalled ? (
                <p
                    className={`whitespace-pre-wrap break-words text-[14px] leading-[1.5] ${message.rich?.recalled && children ? "sr-only" : ""}`}
                >
                    {body === message.body && !message.rich?.recalled && !message.rich?.edited && message.mentions?.length ? (
                        <MentionText message={message} />
                    ) : <EmojiText text={message.rich?.recalled ? "Tin nhắn đã được thu hồi" : body} />}
                </p>
            ) : null}
            {children}
            <footer
                className={
                    position !== "single" && !message.selfSent && !message.fixture
                        ? "sr-only"
                        : "mt-1.5 flex items-center justify-end gap-3"
                }
            >
                {message.selfSent && !message.fixture ? (
                    <MessageStatus
                        group={group}
                        state={status ?? message.deliveryState ?? "sent"}
                    />
                ) : null}
                <time
                    className={`text-[10px] ${message.selfSent && !standaloneMedia ? "text-white" : "text-[var(--ink-subtle)]"}`}
                >
                    {new Date(message.sourceTime).toLocaleTimeString("vi-VN", {
                        hour: "2-digit",
                        minute: "2-digit",
                    })}
                </time>
            </footer>
        </article>
    );
}
