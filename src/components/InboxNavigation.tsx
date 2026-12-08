import { useGSAP } from "@gsap/react";
import { isTauri } from "@tauri-apps/api/core";
import { gsap } from "gsap";
import { Plus, Star } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { api, errorText } from "../api";
import { ChatBubbles, Notifications, NotificationsOff, Options, Users } from "../icons";
import {
    allConversations,
    conversationDragType,
    favorites,
    groupDragType,
    type ConversationGroup,
} from "../inbox-groups";
import {
    GlassButton,
    type GlassButtonProps,
} from "./liquid-glass/glass-button";
import { GlassBadge } from "./liquid-glass/glass-badge";
import { GroupDialog, GroupIcon } from "./GroupDialog";

gsap.registerPlugin(useGSAP);

function NavButton({
    label,
    icon,
    className = "",
    ...props
}: {
    label: string;
    icon: ReactNode;
} & GlassButtonProps) {
    return (
        <GlassButton
            material="tinted"
            pull={false}
            shadow={false}
            aria-label={label}
            className={`h-14! w-full flex-col gap-1! rounded-2xl px-1! text-[10px]! leading-tight text-white/85 hover:bg-white/10 aria-pressed:bg-white/15 aria-pressed:text-white [&_svg]:size-5! ${className}`}
            {...props}
        >
            {icon}
            <span className="w-full truncate text-center">{label}</span>
        </GlassButton>
    );
}

function DoNotDisturbButton({ onError }: { onError: (message: string) => void }) {
    const [enabled, setEnabled] = useState<boolean | null>(null);
    const [hovered, setHovered] = useState(false);
    const icons = useRef<HTMLSpanElement>(null);
    const bell = useRef<HTMLSpanElement>(null);
    const bellOff = useRef<HTMLSpanElement>(null);
    const previous = useRef<boolean | null>(null);
    const showGlass = hovered && enabled !== null;
    const hoverFill = enabled ? "bg-red-600/40" : "bg-white/15";

    useEffect(() => {
        if (!isTauri()) return;
        let active = true;
        void api.doNotDisturbEnabled().then(
            (value) => {
                if (active) setEnabled(value);
            },
            (error) => {
                if (active) onError(errorText(error));
            },
        );
        return () => {
            active = false;
        };
    }, [onError]);

    useGSAP(
        () => {
            const before = previous.current;
            previous.current = enabled;
            if (
                before === null ||
                before === enabled ||
                window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
            ) {
                return;
            }

            const incoming = enabled ? bellOff.current : bell.current;
            const outgoing = enabled ? bell.current : bellOff.current;
            gsap.fromTo(
                outgoing,
                { opacity: 1, scale: 1, rotation: 0 },
                {
                    opacity: 0,
                    scale: 0.82,
                    rotation: -14,
                    duration: 0.15,
                    ease: "power2.out",
                    clearProps: "opacity,transform",
                },
            );
            gsap.fromTo(
                incoming,
                { opacity: 0, scale: 0.82, rotation: 14 },
                {
                    opacity: 1,
                    scale: 1,
                    rotation: 0,
                    duration: 0.23,
                    ease: "power2.out",
                    clearProps: "opacity,transform",
                },
            );
        },
        { scope: icons, dependencies: [enabled], revertOnUpdate: true },
    );

    async function toggle() {
        if (enabled === null) return;
        try {
            await api.setDoNotDisturb(!enabled);
            setEnabled(!enabled);
        } catch (error) {
            onError(errorText(error));
        }
    }

    return (
        <GlassButton
            material="tinted"
            size="icon"
            pull={false}
            shadow={false}
            aria-label="Không làm phiền"
            aria-pressed={enabled === true}
            disabled={enabled === null}
            className={`size-8! rounded-full [&_svg]:size-5! ${enabled ? "text-red-400" : "text-white"} ${showGlass ? hoverFill : "bg-transparent [&>canvas]:invisible"}`}
            onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setHovered(true);
            }}
            onPointerLeave={() => setHovered(false)}
            onClick={toggle}
        >
            <span ref={icons} aria-hidden="true" className="grid size-5 place-items-center">
                <span ref={bell} className={`col-start-1 row-start-1 ${enabled ? "opacity-0" : ""}`}>
                    <Notifications />
                </span>
                <span ref={bellOff} className={`col-start-1 row-start-1 ${enabled ? "" : "opacity-0"}`}>
                    <NotificationsOff />
                </span>
            </span>
        </GlassButton>
    );
}

export function InboxNavigation({
    page,
    groups,
    unreadCounts,
    onNavigate,
    onAddConversation,
    onPin,
    onSave,
    onDelete,
    onMove,
    onError,
    children,
}: {
    page: string;
    groups: ConversationGroup[];
    unreadCounts: ReadonlyMap<string, number>;
    onNavigate: (id: string) => void;
    onAddConversation: (id: string, groupId: string) => void;
    onPin: (id: string) => void;
    onSave: (id: string | null, name: string, icon: string) => void;
    onDelete: (id: string) => void;
    onMove: (source: string, target: string) => void;
    onError: (message: string) => void;
    children: ReactNode;
}) {
    const [editing, setEditing] = useState<string | null>(null);
    const [dropTarget, setDropTarget] = useState<string | null>(null);
    const [dropSuccess, setDropSuccess] = useState<{ id: string; name: string; hadUnread: boolean } | null>(null);
    const stack = useRef<HTMLDivElement>(null);
    const animatedBadge = useRef<HTMLSpanElement>(null);
    const newButton = useRef<HTMLButtonElement>(null);
    const returnFocus = useRef<HTMLElement | null>(null);
    const previousPositions = useRef(new Map<string, number>());
    const editedGroup = groups.find((group) => group.id === editing) ?? null;

    const order = groups.map((group) => group.id).join(",");
    useGSAP(
        () => {
            const positions = new Map<string, number>();
            const items = stack.current?.querySelectorAll<HTMLElement>(
                "[data-group-position]",
            );
            if (!items) return;
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                for (const item of items) {
                    const prior = previousPositions.current.get(
                        item.dataset.groupPosition!,
                    );
                    const offset = item.offsetTop;
                    if (prior !== undefined && offset !== prior)
                        gsap.fromTo(
                            item,
                            { y: prior - offset },
                            {
                                y: 0,
                                duration: 0.23,
                                ease: "power2.out",
                                clearProps: "transform",
                            },
                        );
                }
            }
            for (const item of items)
                positions.set(item.dataset.groupPosition!, item.offsetTop);
            previousPositions.current = positions;
        },
        { scope: stack, dependencies: [order], revertOnUpdate: true },
    );

    useGSAP(
        () => {
            const badge = animatedBadge.current;
            if (!badge || !dropSuccess) return;

            const dismiss = () => setDropSuccess(current => current === dropSuccess ? null : current);
            const select = gsap.utils.selector(badge);
            const success = select("[data-success-fill]");
            if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                gsap.set(success, { opacity: 1 });
                gsap.delayedCall(1.6, dismiss);
                return;
            }

            const check = select("[data-success-check]");
            const transition = gsap.timeline({ defaults: { ease: "power2.out" }, onComplete: dismiss });
            if (dropSuccess.hadUnread) {
                transition.to(success, { opacity: 1, duration: 0.24 }, 0);
            } else {
                transition.from(badge, { opacity: 0, scale: 0.82, duration: 0.24, ease: "back.out(1.4)" }, 0);
            }
            transition
                .from(check, { attr: { "stroke-dashoffset": 1 }, duration: 0.28 }, 0.12)
                .to(success, { opacity: 0, duration: 0.26, ease: "sine.inOut" }, 1.38);
        },
        { scope: stack, dependencies: [dropSuccess], revertOnUpdate: true },
    );

    function edit(id: string, trigger: HTMLElement) {
        returnFocus.current = trigger;
        setEditing(id);
    }

    function targetProps(id: string, reorder = false): GlassButtonProps {
        return {
            className:
                dropTarget === id ? "bg-white/20! ring-1 ring-inset ring-white/55" : "",
            onDragOver: (event: DragEvent) => {
                const isConversation =
                    event.dataTransfer.types.includes(conversationDragType);
                if (
                    !isConversation &&
                    !(reorder && event.dataTransfer.types.includes(groupDragType))
                )
                    return;
                event.preventDefault();
                event.dataTransfer.dropEffect = isConversation ? "copy" : "move";
                setDropTarget(id);
            },
            onDragLeave: (event: DragEvent) => {
                if (
                    event.relatedTarget instanceof Node &&
                    event.currentTarget.contains(event.relatedTarget)
                )
                    return;
                setDropTarget((current) => (current === id ? null : current));
            },
            onDrop: (event: DragEvent) => {
                const conversation = event.dataTransfer.getData(conversationDragType);
                const group = event.dataTransfer.getData(groupDragType);
                if (!conversation && !(group && reorder)) return;
                event.preventDefault();
                setDropTarget(null);
                if (conversation) {
                    if (id === favorites) onPin(conversation);
                    else {
                        const destination = groups.find(item => item.id === id);
                        if (!destination || destination.conversations.includes(conversation)) return;
                        onAddConversation(conversation, id);
                        setDropSuccess({ id, name: destination.name, hadUnread: (unreadCounts.get(id) ?? 0) > 0 });
                    }
                } else onMove(group, id);
            },
        };
    }

    function groupBadge(id: string) {
        const unread = unreadCounts.get(id) ?? 0;
        const success = dropSuccess?.id === id ? dropSuccess : null;
        if (unread === 0 && !success) return null;

        return (
            <span
                ref={success ? animatedBadge : undefined}
                aria-hidden="true"
                className="pointer-events-none absolute top-1 right-1 z-10 inline-flex"
            >
                <GlassBadge
                    mode="static"
                    showGlass={unread > 0}
                    tint={0.96}
                    className={`relative h-[18px] min-w-[18px] text-[10px]! text-white tabular-nums ${unread > 0 ? "bg-red-700 shadow-[inset_0_1px_0_#ffffff55]" : ""}`}
                >
                    <span className="px-1.5">{unread > 0 ? unread : null}</span>
                    {success && (
                        <span
                            data-success-fill=""
                            className={`absolute inset-0 grid place-items-center rounded-full bg-green-700 bg-linear-to-b from-white/20 to-transparent text-white shadow-[inset_0_1px_0_#ffffff55] ${success.hadUnread ? "opacity-0" : ""}`}
                        >
                            <svg viewBox="0 0 16 16" className="size-3" fill="none" aria-hidden="true">
                                <path
                                    data-success-check=""
                                    d="m3 8 3.2 3.2L13 4.4"
                                    pathLength="1"
                                    stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
                                    strokeDasharray="1" strokeDashoffset="0"
                                />
                            </svg>
                        </span>
                    )}
                </GlassBadge>
            </span>
        );
    }

    return (
        <nav
            aria-label="Điều hướng chính"
            className="flex w-[84px] shrink-0 flex-col items-center gap-1 bg-[var(--glass-rail)] px-2 pr-0"
        >
            <span role="status" className="sr-only">
                {dropSuccess && `Đã thêm hội thoại vào nhóm ${dropSuccess.name}`}
            </span>
            <NavButton
                label="Tin nhắn"
                icon={<ChatBubbles aria-hidden="true" />}
                aria-pressed={page === allConversations}
                onClick={() => onNavigate(allConversations)}
            />
            <NavButton
                label="Yêu thích"
                icon={<Star aria-hidden="true" />}
                aria-pressed={page === favorites}
                onClick={() => onNavigate(favorites)}
                {...targetProps(favorites)}
            />
            <div
                ref={stack}
                className="relative flex min-h-0 w-full flex-1 flex-col gap-1 overflow-visible overscroll-contain p-0.5 [scrollbar-width:none]"
            >
                {groups.map((group) => (
                    <div
                        key={group.id}
                        data-group-position={group.id}
                        className="relative shrink-0"
                    >
                        <NavButton
                            label={group.name}
                            icon={<GroupIcon name={group.icon} />}
                            title={`${group.name} · Nhấp đúp hoặc F2 để chỉnh sửa`}
                            aria-pressed={page === group.id}
                            aria-description={unreadCounts.get(group.id) ? `${unreadCounts.get(group.id)} tin nhắn chưa đọc` : undefined}
                            aria-keyshortcuts="F2"
                            draggable
                            onClick={() => onNavigate(group.id)}
                            onDoubleClick={(event) => edit(group.id, event.currentTarget)}
                            onContextMenu={(event) => {
                                event.preventDefault();
                                edit(group.id, event.currentTarget);
                            }}
                            onKeyDown={(event) => {
                                if (event.key !== "F2") return;
                                event.preventDefault();
                                edit(group.id, event.currentTarget);
                            }}
                            onDragStart={(event) => {
                                event.dataTransfer.setData(groupDragType, group.id);
                                event.dataTransfer.effectAllowed = "move";
                            }}
                            onDragEnd={() => setDropTarget(null)}
                            {...targetProps(group.id, true)}
                        />
                        {groupBadge(group.id)}
                    </div>
                ))}
                <NavButton
                    label="Tạo nhóm"
                    icon={<Plus aria-hidden="true" />}
                    ref={newButton}
                    onClick={(event) => edit("new", event.currentTarget)}
                />
            </div>
            <div className="flex w-full shrink-0 flex-col gap-1 items-center">
                <NavButton
                    label="Danh bạ"
                    icon={<Users aria-hidden="true" />}
                    aria-pressed={page === "contacts"}
                    onClick={() => onNavigate("contacts")}
                />
                <NavButton
                    label="Hệ thống"
                    icon={<Options aria-hidden="true" />}
                    aria-pressed={page === "system"}
                    onClick={() =>
                        onNavigate(page === "system" ? allConversations : "system")
                    }
                />
                <DoNotDisturbButton onError={onError} />
                {children}
            </div>
            {editing && (
                <GroupDialog
                    key={editing}
                    group={editedGroup}
                    groups={groups}
                    finalFocus={() =>
                        returnFocus.current?.isConnected
                            ? returnFocus.current
                            : newButton.current
                    }
                    onClose={() => setEditing(null)}
                    onSave={(name, icon) => {
                        onSave(editedGroup?.id ?? null, name, icon);
                        setEditing(null);
                    }}
                    onDelete={() => {
                        if (editedGroup) onDelete(editedGroup.id);
                        setEditing(null);
                        requestAnimationFrame(() => newButton.current?.focus());
                    }}
                    canMoveUp={groups.findIndex((group) => group.id === editing) > 0}
                    canMoveDown={Boolean(
                        editedGroup && groups.at(-1)?.id !== editedGroup.id,
                    )}
                    onMove={(direction) => {
                        const index = groups.findIndex((group) => group.id === editing);
                        const target = groups[index + direction];
                        if (editedGroup && target) onMove(editedGroup.id, target.id);
                    }}
                />
            )}
        </nav>
    );
}
