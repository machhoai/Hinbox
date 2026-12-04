import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { Plus, Star } from "lucide-react";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { ChatBubbles, Options, Users } from "../icons";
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

export function InboxNavigation({
  page,
  groups,
  onNavigate,
  onAddConversation,
  onPin,
  onSave,
  onDelete,
  onMove,
  children,
}: {
  page: string;
  groups: ConversationGroup[];
  onNavigate: (id: string) => void;
  onAddConversation: (id: string, groupId: string) => void;
  onPin: (id: string) => void;
  onSave: (id: string | null, name: string, icon: string) => void;
  onDelete: (id: string) => void;
  onMove: (source: string, target: string) => void;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const stack = useRef<HTMLDivElement>(null);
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
          else onAddConversation(conversation, id);
        } else onMove(group, id);
      },
    };
  }

  return (
    <nav
      aria-label="Điều hướng chính"
      className="flex w-[84px] shrink-0 flex-col items-center gap-1 bg-[var(--glass-rail)] px-2 pr-0"
    >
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
      <NavButton
        label="Danh bạ"
        icon={<Users aria-hidden="true" />}
        aria-pressed={page === "contacts"}
        onClick={() => onNavigate("contacts")}
      />
      <div
        ref={stack}
        className="relative flex min-h-0 w-full flex-1 flex-col gap-1 overflow-y-auto overscroll-contain p-0.5 [scrollbar-width:none]"
      >
        {groups.map((group) => (
          <div
            key={group.id}
            data-group-position={group.id}
            className="shrink-0"
          >
            <NavButton
              label={group.name}
              icon={<GroupIcon name={group.icon} />}
              title={`${group.name} · Nhấp đúp hoặc F2 để chỉnh sửa`}
              aria-pressed={page === group.id}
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
          </div>
        ))}
        <NavButton
          label="Tạo nhóm"
          icon={<Plus aria-hidden="true" />}
          ref={newButton}
          onClick={(event) => edit("new", event.currentTarget)}
        />
      </div>
      <div className="flex w-full shrink-0 flex-col items-center">
        <NavButton
          label="Hệ thống"
          icon={<Options aria-hidden="true" />}
          aria-pressed={page === "system"}
          onClick={() =>
            onNavigate(page === "system" ? allConversations : "system")
          }
        />
        {children}
      </div>
      {editing && (
        <GroupDialog
          key={editing}
          group={editedGroup}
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
