import { GlassButton } from "./liquid-glass/glass-button";
import { useAvatar } from "../avatar";
import { zaloDisplayMarks, zaloParts } from "../zalo-format";
import { mediaURL } from "../rich-api";
import { MessageStatus } from "./MessageStatus";
import { Emoji, EmojiText } from "./Emoji";
import { ConversationMuteStatus } from "./ConversationMuteStatus";
import { conversationPreview } from "../conversation-preview";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Fragment, memo, useState } from "react";
import { UserRound } from "lucide-react";
import { Sun, Moon, Monitor, Star } from "../icons";
import type { Conversation, Message } from "../contracts";
import type { BubblePosition } from "../message-grouping";
import { isStandaloneMedia, messageBody, standaloneMessageEmoji } from "../message-presentation";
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
                <GlassButton
                    key={choice}
                    material="tinted"
                    size="icon"
                    pull={false}
                    shadow={false}
                    title={label}
                    aria-label={label}
                    aria-pressed={value === choice}
                    onClick={() => onChange(choice)}
                    className={`size-5.5! rounded-full transition-colors ${value === choice ? "bg-[#dfdaf8] text-[#30294f]" : "text-[#b2afbb] hover:bg-white/10 hover:text-white"}`}
                >
                    <Icon size={14} />
                </GlassButton>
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
function avatarInitials(name: string) {
    return name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toLocaleUpperCase("vi");
}

function GroupAvatarPhoto({
    fileId,
    name,
    className,
}: {
    fileId: string | null;
    name: string;
    className: string;
}) {
    const [failed, setFailed] = useState(false);
    return (
        <span
            className={`relative grid aspect-square place-items-center overflow-hidden rounded-full bg-[var(--zalo-surface)] text-[var(--zalo-ink)] ${className}`}
        >
            {fileId && !failed ? (
                <img
                    src={mediaURL(fileId)}
                    alt=""
                    decoding="async"
                    onError={() => setFailed(true)}
                    className="absolute inset-0 size-full object-cover"
                />
            ) : (
                avatarInitials(name) || <UserRound className="size-1/2" />
            )}
        </span>
    );
}

function GroupAvatar({
    group,
}: {
    group: NonNullable<ReturnType<typeof useAvatar>["group"]>;
}) {
    const photos = group.total > 4 ? 3 : group.total;
    return (
        <GlassButton asChild size="icon" tint={0} pull={true} shadow={false} className="p-1!">
            <div className="absolute -inset-px grid! size-auto! cursor-inherit! grid-cols-4 items-center gap-y-0.5 rounded-[inherit] p-0.5! text-[10px] leading-none motion-safe:[&:not([data-glass-ready])]:transition-transform motion-safe:hover:[&:not([data-glass-ready])]:scale-[1.04]">
                {Array.from({ length: photos }, (_, index) => {
                    const member = group.members[index];
                    const placement =
                        photos === 1
                            ? "col-span-4"
                            : photos === 3 && group.total === 3 && index === 2
                                ? "col-span-2 col-start-2 mx-px"
                                : "col-span-2 mx-px";
                    return (
                        <GroupAvatarPhoto
                            key={`${index}:${member?.fileId ?? ""}`}
                            className={placement}
                            name={member?.name ?? ""}
                            fileId={member?.fileId ?? null}
                        />
                    );
                })}
                {group.total > 4 && (
                    <span
                        className={`col-span-2 mx-px grid aspect-square place-items-center whitespace-nowrap rounded-full bg-[var(--zalo-ink)] text-[var(--zalo-surface)] tabular-nums ${group.total > 1002 ? "text-[7px] tracking-[-0.04em]" : ""}`}
                    >
                        {group.total - 3}
                    </span>
                )}
            </div>
        </GlassButton>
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
        group,
    } = useAvatar(
        conversationId,
        messageId,
        senderKey,
        true,
        contactId,
        lookupId,
    );
    const showGroup = !avatarFile && group;
    return (
        <div
            ref={avatarRef}
            title={showGroup ? `${group.total} thành viên` : avatarHint}
            aria-hidden="true"
            className={`grid relative shrink-0 place-items-center ${size === "bubble" ? "size-8 rounded-full text-[10px]" : "rounded-md"} font-semibold tracking-tight ${size === "small" ? "size-11 text-[12px]" : size === "bubble" ? "" : "size-14 text-base"} ${showGroup ? "text-[var(--zalo-ink)]" : platform === "zalo" ? "bg-[var(--zalo-surface)] text-[var(--zalo-ink)]" : "bg-[var(--messenger-surface)] text-[var(--messenger-ink)]"}`}
        >
            {avatarFile ? (
                <img
                    src={mediaURL(avatarFile)}
                    alt=""
                    onError={avatarError}
                    className="absolute inset-0 size-full rounded-[inherit] object-cover"
                    decoding="async"
                />
            ) : showGroup ? (
                <GroupAvatar group={group} />
            ) : (
                avatarInitials(name) || "U"
            )}
            {platform ? (
                <img
                    src={platform === "messenger" ? messengerLogo : zaloLogo}
                    alt=""
                    aria-hidden="true"
                    width={22}
                    height={22}
                    className={`absolute -right-1.5 shrink-0 object-contain -bottom-0.5 size-4`}
                />
            ) : null}
        </div>
    );
}
export const ConversationRowContent = memo(function ConversationRowContent({
    conversation: c,
    selected,
}: {
    conversation: Conversation;
    selected: boolean;
}) {
    const hasUnread = c.unread > 0 || c.markedUnread;
    const previewColor = selected
        ? "text-[var(--brand)]"
        : hasUnread
            ? "text-[var(--ink)]"
            : "text-[var(--ink-muted)]";

    return (
        <>
            <Avatar
                name={c.title}
                conversationId={c.fixture ? undefined : c.id}
                platform={c.platform}
            />
            <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-end justify-between gap-2">
                    <div className="flex min-w-0 gap-1.5 w-full items-center">
                        <div className="flex items-center gap-1.5 flex-1">
                            <strong className={`min-w-0 max-w-40 truncate text-[14px] text-[var(--ink)] ${hasUnread ? "font-bold" : "font-semibold"}`}>
                                <EmojiText text={c.title} />
                            </strong>
                            <ConversationMuteStatus expiresAt={c.notificationMute?.expiresAt} size={14} />
                        </div>
                        {c.unread > 0 ? (
                            <span className="grid aspect-square h-4! w-4! flex items-center justify-center bg-red-500 rounded-full text-[9px] text-white leading-none">
                                {c.unread}
                            </span>
                        ) : c.markedUnread ? (
                            <span
                                role="img"
                                aria-label="Đánh dấu chưa đọc"
                                className="size-2 shrink-0 rounded-full bg-red-500"
                            />
                        ) : null}

                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <p
                        className={`min-w-0 flex-1 truncate text-[12px] ${hasUnread ? "font-semibold" : "font-normal"} ${previewColor}`}
                    >
                        <EmojiText text={conversationPreview(c)} />
                    </p>
                    <time className="shrink-0 text-[11px] text-[var(--ink-subtle)]">
                        {new Date(c.updatedAt).toLocaleTimeString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                        })}
                    </time>
                </div>
                <span className="mt-0.5 block text-[10px] text-[var(--ink-subtle)]">
                    {c.platform === "messenger" ? "Messenger" : "Zalo"}
                </span>
            </div>
        </>
    );
});

export function ConversationPin({ title, pinned, onPin }: { title: string; pinned: boolean; onPin: () => void }) {
    return (
        <GlassButton size="icon" material="clear" tint={0.1} shadow={false} pull={false}
            type="button"
            aria-label={`${pinned ? "Bỏ ghim" : "Ghim"} hội thoại ${title}`}
            aria-pressed={pinned}
            onClick={onPin}
            onDragStart={event => event.preventDefault()}
            title={pinned ? "Bỏ ghim" : "Ghim hội thoại"}
            className={`rounded-lg text-[var(--brand)] hover:bg-[var(--brand-soft)] ${pinned ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"}`}
        >
            <Star className={`${pinned ? "fill-[var(--brand)]" : undefined} w-[13px]!`} />
        </GlassButton>
    );
}
function MentionText({ message, renderText }: {
    message: Message;
    renderText: (text: string) => ReactNode;
}) {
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
                {renderText(plain)}
                <strong className="rounded bg-black/10 px-0.5 font-bold" title={uid === "-1" ? "Nhắc đến mọi người" : message.mentionNames?.[uid] ?? "Nhắc đến thành viên"}>
                    <EmojiText text={displayLabel} />
                </strong>
            </Fragment>
        );
    });
    return <>{fragments}{renderText(message.body.slice(previous))}</>;
}

export function MessageBubble({
    message,
    children,
    sender,
    position = "single",
    onOpenLink,
    pendingStyles,
}: {
    message: Message;
    children?: ReactNode;
    sender?: string;
    position?: BubblePosition;
    onOpenLink?: (index: number) => void;
    pendingStyles?: NonNullable<Message["rich"]>["zaloStyles"];
}) {
    const body = children ? messageBody(message) : message.body;
    const standaloneMedia = !!children && isStandaloneMedia(message);
    const styles = body === message.body ? pendingStyles ?? message.rich?.zaloStyles : undefined;
    const standaloneEmoji = styles?.length ? undefined : standaloneMessageEmoji(message);
    const withoutSurface = standaloneMedia || standaloneEmoji !== undefined;
    const hasReactions = children && !message.fixture && !message.rich?.recalled && !!message.rich?.reactions.length;
    const previews = message.rich?.linkPreviews;
    const linkPattern = /(https?:\/\/[^\s<>"']+)/gi;
    function matchLink(part: string) {
        const exact = previews?.findIndex((preview) => preview.url === part) ?? -1;
        if (exact >= 0) return { url: part, index: exact };
        const url = part.replace(/[),.!?;]+$/u, "");
        const normalized = URL.canParse(url) ? new URL(url).href : url;
        return {
            url,
            index: previews?.findIndex((preview) => preview.url === url || preview.url === normalized) ?? -1,
        };
    }
    function renderLink(url: string, index: number) {
        if (!/^https?:\/\//i.test(url)) return url;
        return (
            <a
                href={url}
                className="underline decoration-current/60 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-current"
                onClick={(event) => {
                    event.preventDefault();
                    onOpenLink?.(index);
                }}
            >
                {url}
            </a>
        );
    }
    function renderText(text: string) {
        if (!onOpenLink || !previews?.length) return <EmojiText text={text} />;
        return text.split(linkPattern).map((part, index) => {
            if (index % 2 === 0) return <EmojiText key={index} text={part} />;
            const match = matchLink(part);
            if (match.index < 0) return part;
            return (
                <Fragment key={index}>
                    {renderLink(match.url, match.index)}
                    {part.slice(match.url.length)}
                </Fragment>
            );
        });
    }
    function renderZaloText() {
        if (!styles?.length) return null;
        let offset = 0;
        const mentions = message.mentions ?? [];
        return zaloParts(body, styles, [], mentions.flatMap(({ pos, len }) => [pos, pos + len])).map(({ text, marks, prefix, indent }, index) => {
            const start = offset;
            offset += text.length;
            const mention = mentions.find(({ pos, len }) => pos <= start && offset <= pos + len);
            return <span key={index} data-draft-format={zaloDisplayMarks(marks).join(" ")} data-list-prefix={prefix || undefined}
                style={indent ? { marginInlineStart: indent } : undefined} className={mention ? "rounded bg-black/10 font-bold" : undefined}
                title={mention && (mention.uid === "-1" ? "Nhắc đến mọi người" : "Nhắc đến thành viên")}>
                {renderText(text)}
            </span>;
        });
    }
    const inlineLinks = onOpenLink && previews?.length
        ? new Set([...body.matchAll(linkPattern)].map(([part]) => matchLink(part).index))
        : null;
    return (
        <article
            data-bubble-position={position}
            title={new Date(message.sourceTime).toLocaleString("vi-VN")}
            className={`relative w-fit rounded-[18px] ${hasReactions ? "mb-3" : ""} ${withoutSurface ? "text-[var(--ink)]" : "px-4 py-2"} ${message.selfSent ? `ml-auto max-w-[min(100%,450px)] ${withoutSurface ? "" : "outgoing-message"}` : `max-w-[min(100%,430px)] ${withoutSurface ? "" : "incoming-message"}`} ${message.selfSent ? (position === "first" ? "rounded-br-[5px]" : position === "middle" ? "rounded-tr-[5px] rounded-br-[5px]" : position === "last" ? "rounded-tr-[5px]" : "") : position === "first" ? "rounded-bl-[5px]" : position === "middle" ? "rounded-tl-[5px] rounded-bl-[5px]" : position === "last" ? "rounded-tl-[5px]" : ""}`}
        >
            {sender ? (
                <p className="text-[13px] w-fit truncate font-bold text-[var(--ink)] mb-1.5">
                    <EmojiText text={sender} />
                </p>
            ) : null}
            {standaloneEmoji ? (
                <p className="px-0.5 text-[48px] leading-none [&>[role=img]]:block">
                    <Emoji value={standaloneEmoji} />
                </p>
            ) : body || message.rich?.recalled ? (
                <p
                    className={`whitespace-pre-wrap wrap-anywhere text-[14px] leading-[1.5] ${styles?.length ? "zalo-formatted-text" : ""} ${message.rich?.recalled && children ? "sr-only" : ""}`}
                >
                    {styles?.length ? renderZaloText() : body === message.body && !message.rich?.recalled && !message.rich?.edited && message.mentions?.length ? (
                        <MentionText message={message} renderText={renderText} />
                    ) : message.rich?.recalled ? "Tin nhắn đã được thu hồi" : renderText(body)}
                </p>
            ) : null}
            {inlineLinks && !message.rich?.recalled && previews?.map((preview, index) =>
                inlineLinks.has(index) ? null : (
                    <p key={preview.url} className="wrap-anywhere text-[14px] leading-[1.5]">
                        {renderLink(preview.url, index)}
                    </p>
                ),
            )}
            {children}
        </article>
    );
}

export function MessageMetadata({
    message,
    status,
    group = false,
    showDelivery = true,
    className = "",
}: {
    message: Message;
    status?: string;
    group?: boolean;
    showDelivery?: boolean;
    className?: string;
}) {
    const time = new Date(message.sourceTime);
    return (
        <footer className={` mt-1 flex w-fit items-center gap-1.5 rounded-full px-1.5 text-[11px] leading-4 text-[var(--ink-muted)] ${message.selfSent ? "ml-auto" : ""} ${className}`}>
            {showDelivery && message.selfSent && !message.fixture ? (
                <MessageStatus group={group} state={status ?? message.deliveryState ?? "sent"} readBy={message.readBy} />
            ) : null}
            <time dateTime={time.toISOString()}>
                {time.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
            </time>
        </footer>
    );
}
