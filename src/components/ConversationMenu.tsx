import {
    MenuContent,
    MenuContextTrigger,
    MenuSub,
    MenuSubTrigger,
    type MenuController,
} from "@ui-sdk/react/menu";
import {
    Bell,
    BellOff,
    Check,
    ChevronRight,
    Ellipsis,
    FolderInput,
    Mail,
    MailOpen,
    Star,
} from "lucide-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import type { Conversation, MuteChoice } from "../contracts";
import { useConversationMuted } from "../conversation-mute";
import { conversationDragType, type ConversationGroup } from "../inbox-groups";
import { GroupIcon } from "./GroupDialog";
import { GlassButton } from "./liquid-glass/glass-button";
import { GlassCard } from "./liquid-glass/glass-card";
import {
    GlassDropdownMenu,
    GlassDropdownMenuItem,
    GlassDropdownMenuTrigger,
} from "./liquid-glass/glass-dropdown-menu";

export function ConversationMenuRow({
    row,
    id,
    controller,
}: {
    row: ReactElement;
    id: string;
    controller: MenuController<string>;
}) {
    return (
        <MenuContextTrigger
            render={row}
            payload={id}
            controller={controller}
            draggable
            onDragStart={(event) => {
                event.dataTransfer.setData(conversationDragType, id);
                event.dataTransfer.effectAllowed = "copy";
            }}
        />
    );
}

export function ConversationMenuButton({
    conversation,
    controller,
}: {
    conversation: Conversation;
    controller: MenuController<string>;
}) {
    return (
        <GlassDropdownMenuTrigger
            asChild
            controller={controller}
            payload={conversation.id}
        >
            <GlassButton
                size="icon"
                material="clear"
                tint={0.1}
                pull={false}
                shadow={false}
                aria-label={`Thao tác hội thoại ${conversation.title}`}
                title="Thao tác hội thoại"
                className="rounded-lg text-[var(--ink-muted)] opacity-0 hover:bg-[var(--brand-soft)] focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
                onDragStart={(event) => event.preventDefault()}
            >
                <Ellipsis aria-hidden="true" className="w-[13px]!" />
            </GlassButton>
        </GlassDropdownMenuTrigger>
    );
}

function MenuSurface({
    children,
    ...props
}: Omit<ComponentProps<typeof MenuContent>, "children" | "render" | "className"> & { children: ReactNode }) {
    return (
        <MenuContent
            data-glass-skip=""
            collisionPadding={8}
            className="group/glass overflow-visible flex max-h-[min(22rem,var(--available-height,calc(100dvh-1rem)))] w-max min-w-[min(12rem,var(--available-width,calc(100dvw-1rem)))] max-w-[min(18rem,var(--available-width,calc(100dvw-1rem)))] flex-col rounded-xl! p-2! text-sm outline-none motion-safe:data-[starting-style]:opacity-0 motion-safe:transition-opacity"
            render={<GlassCard blur={2} tint={0.5} />}
            {...props}
        >
            <div className="min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain">
                {children}
            </div>
        </MenuContent>
    );
}

const muteOptions: Record<Conversation["platform"], { choice: MuteChoice; label: string }[]> = {
    zalo: [
        { choice: "hour1", label: "Trong 1 giờ" },
        { choice: "hours4", label: "Trong 4 giờ" },
        { choice: "morning", label: "Đến 8:00 sáng" },
    ],
    messenger: [
        { choice: "minutes15", label: "Trong 15 phút" },
        { choice: "hour1", label: "Trong 1 giờ" },
        { choice: "hours8", label: "Trong 8 giờ" },
        { choice: "hours24", label: "Trong 24 giờ" },
    ],
};

const submenuTriggerClass = "flex h-10 cursor-pointer items-center gap-2.5 rounded-xl px-3.5 font-medium outline-none data-[highlighted]:bg-current/10 data-[open]:bg-current/10";

export function ConversationMenu({
    controller,
    conversation,
    groups,
    pinned,
    onTarget,
    onPin,
    onRead,
    onMute,
    onMembership,
}: {
    controller: MenuController<string>;
    conversation: Conversation | undefined;
    groups: ConversationGroup[];
    pinned: boolean;
    onTarget: (id: string) => void;
    onPin: (id: string) => void;
    onRead: (conversation: Conversation, unread: boolean) => Promise<void>;
    onMute: (conversation: Conversation, choice: MuteChoice) => Promise<void>;
    onMembership: (id: string, groupId: string, member: boolean) => void;
}) {
    const unread =
        !!conversation && (conversation.unread > 0 || !!conversation.markedUnread);
    const mute = conversation?.notificationMute;
    const muted = useConversationMuted(mute?.expiresAt);
    const muteSending = mute?.syncState === "sending";
    return (
        <GlassDropdownMenu
            controller={controller}
            onPayloadChange={(payload) => {
                if (typeof payload === "string") {
                    onTarget(payload);
                }
            }}
            pendingAnnouncement="Đang cập nhật hội thoại"
        >
            <MenuSurface align="start" sideOffset={5} aria-label="Thao tác hội thoại">
                {conversation && (
                    <>
                        <GlassDropdownMenuItem
                            value="pin"
                            onSelect={() => onPin(conversation.id)}
                        >
                            <Star
                                aria-hidden="true"
                                className={pinned ? "fill-current" : undefined}
                            />
                            {pinned ? "Bỏ đánh dấu sao" : "Đánh dấu sao"}
                        </GlassDropdownMenuItem>
                        <GlassDropdownMenuItem
                            value="read"
                            onSelect={() => onRead(conversation, !unread)}
                        >
                            {unread ? (
                                <MailOpen aria-hidden="true" />
                            ) : (
                                <Mail aria-hidden="true" />
                            )}
                            {unread ? "Đánh dấu đã đọc" : "Đánh dấu chưa đọc"}
                        </GlassDropdownMenuItem>
                        {muted ? (
                            <GlassDropdownMenuItem value="unmute" disabled={muteSending} onSelect={() => onMute(conversation, "unmute")}>
                                <Bell aria-hidden="true" />
                                Bật thông báo
                            </GlassDropdownMenuItem>
                        ) : (
                            <MenuSub>
                                <MenuSubTrigger className={submenuTriggerClass} disabled={muteSending}>
                                    <BellOff size={16} aria-hidden="true" />
                                    Tắt thông báo
                                    <ChevronRight size={15} className="ml-auto" aria-hidden="true" />
                                </MenuSubTrigger>
                                <MenuSurface sideOffset={10} aria-label="Thông báo hội thoại">
                                    {muteOptions[conversation.platform].map(({ choice, label }) => (
                                        <GlassDropdownMenuItem key={choice} value={choice} onSelect={() => onMute(conversation, choice)}>
                                            {label}
                                        </GlassDropdownMenuItem>
                                    ))}
                                    <GlassDropdownMenuItem value="forever" onSelect={() => onMute(conversation, "forever")}>
                                        Đến khi tôi thay đổi
                                    </GlassDropdownMenuItem>
                                </MenuSurface>
                            </MenuSub>
                        )}
                        <MenuSub>
                            <MenuSubTrigger className={submenuTriggerClass}>
                                <FolderInput size={16} aria-hidden="true" />
                                Đưa vào nhóm
                                <ChevronRight
                                    size={15}
                                    className="ml-auto"
                                    aria-hidden="true"
                                />
                            </MenuSubTrigger>
                            <MenuSurface sideOffset={10} aria-label="Nhóm hội thoại">
                                {groups.length ? (
                                    groups.map((group) => {
                                        const member = group.conversations.includes(
                                            conversation.id,
                                        );
                                        return (
                                            <GlassDropdownMenuItem
                                                key={group.id}
                                                value={group.id}
                                                aria-label={
                                                    member
                                                        ? `Gỡ khỏi nhóm ${group.name}`
                                                        : `Thêm vào nhóm ${group.name}`
                                                }
                                                onSelect={() =>
                                                    onMembership(conversation.id, group.id, !member)
                                                }
                                            >
                                                <GroupIcon name={group.icon} />
                                                <span className="min-w-0 flex-1 truncate">
                                                    {group.name}
                                                </span>
                                                {member && <Check aria-hidden="true" />}
                                            </GlassDropdownMenuItem>
                                        );
                                    })
                                ) : (
                                    <GlassDropdownMenuItem value="empty" disabled>
                                        Chưa có nhóm
                                    </GlassDropdownMenuItem>
                                )}
                            </MenuSurface>
                        </MenuSub>
                    </>
                )}
            </MenuSurface>
        </GlassDropdownMenu>
    );
}
