import {
  MenuContent,
  MenuContextTrigger,
  MenuSub,
  MenuSubTrigger,
  type MenuController,
} from "@ui-sdk/react/menu";
import {
  Check,
  ChevronRight,
  Ellipsis,
  FolderInput,
  Mail,
  MailOpen,
  Star,
} from "lucide-react";
import type { ComponentProps, ReactElement } from "react";
import type { Conversation } from "../contracts";
import { conversationDragType, type ConversationGroup } from "../inbox-groups";
import { GroupIcon } from "./GroupDialog";
import { GlassButton } from "./liquid-glass/glass-button";
import { GlassCard } from "./liquid-glass/glass-card";
import {
  GlassDropdownMenu,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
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
        material="tinted"
        pull={false}
        shadow={false}
        aria-label={`Thao tác hội thoại ${conversation.title}`}
        title="Thao tác hội thoại"
        className="h-8! w-7 rounded-lg px-0! text-[var(--ink-muted)] opacity-0 hover:bg-[var(--brand-soft)] focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
        onDragStart={(event) => event.preventDefault()}
      >
        <Ellipsis aria-hidden="true" />
      </GlassButton>
    </GlassDropdownMenuTrigger>
  );
}

function MenuSurface({
  className = "",
  ...props
}: ComponentProps<typeof MenuContent>) {
  return (
    <MenuContent
      data-glass-skip=""
      className={`group/glass min-w-48 max-w-[min(18rem,calc(100vw-2rem))] rounded-2xl! p-1.5 text-sm outline-none motion-safe:data-[starting-style]:opacity-0 motion-safe:transition-opacity ${className}`}
      render={<GlassCard blur={12} tint={0.9} />}
      {...props}
    />
  );
}

export function ConversationMenu({
  controller,
  conversation,
  groups,
  pinned,
  onTarget,
  onPin,
  onRead,
  onMembership,
}: {
  controller: MenuController<string>;
  conversation: Conversation | undefined;
  groups: ConversationGroup[];
  pinned: boolean;
  onTarget: (id: string) => void;
  onPin: (id: string) => void;
  onRead: (conversation: Conversation, unread: boolean) => Promise<void>;
  onMembership: (id: string, groupId: string, member: boolean) => void;
}) {
  const unread =
    !!conversation && (conversation.unread > 0 || !!conversation.markedUnread);
  return (
    <GlassDropdownMenu
      controller={controller}
      onPayloadChange={(payload) => {
        if (typeof payload === "string") onTarget(payload);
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
            <GlassDropdownMenuSeparator />
            <MenuSub>
              <MenuSubTrigger className="flex h-10 cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 font-medium outline-none data-[highlighted]:bg-current/10 data-[open]:bg-current/10">
                <FolderInput size={16} aria-hidden="true" />
                Đưa vào nhóm
                <ChevronRight
                  size={15}
                  className="ml-auto"
                  aria-hidden="true"
                />
              </MenuSubTrigger>
              <MenuSurface sideOffset={5} aria-label="Nhóm hội thoại">
                <div className="max-h-[min(20rem,60vh)] overflow-y-auto overscroll-contain">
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
                </div>
              </MenuSurface>
            </MenuSub>
          </>
        )}
      </MenuSurface>
    </GlassDropdownMenu>
  );
}
