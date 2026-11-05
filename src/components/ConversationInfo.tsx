import { useState } from "react";
import { X, Users } from "../icons";
import type { Conversation } from "../contracts";
import { Avatar } from "./DesignSystem";
import { EmojiText } from "./Emoji";
import { SharedMediaGroup } from "./SharedMediaGroup";
export function ConversationInfo({
  conversation,
  onClose,
  overlay = false,
}: {
  conversation: Conversation;
  onClose: () => void;
  overlay?: boolean;
}) {
  const [membersOpen, setMembersOpen] = useState(true);
  return (
    <aside
      aria-label="Thông tin hội thoại"
      className={`flex min-h-0 flex-col gap-2 overflow-y-auto ${overlay ? "absolute inset-y-1 right-1 z-30 w-[280px] rounded-[28px] bg-[var(--glass-rail)] p-1 shadow-2xl" : "w-[280px]"}`}
    >
      <section className="shrink-0 rounded-[28px] bg-[var(--surface-raised)] px-5 pb-4 pt-5 text-[var(--ink)]">
        <header className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-[22px] font-semibold tracking-[-0.7px]">
            {conversation.kind === "group"
              ? "Thông tin nhóm"
              : "Thông tin chat"}
          </h2>
          <button
            onClick={onClose}
            aria-label="Đóng thông tin hội thoại"
            className="grid size-7 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--selected)]"
          >
            <X size={16} />
          </button>
        </header>
        <div className="mb-5 flex items-center gap-3">
          <Avatar
            name={conversation.title}
            platform={conversation.platform}
            size="small"
            conversationId={conversation.fixture ? undefined : conversation.id}
          />
          <strong className="min-w-0 truncate text-sm">
            <EmojiText text={conversation.title} />
          </strong>
        </div>
        <h3 className="mb-2 text-[13px] font-bold">Nội dung đã chia sẻ</h3>
        {(["image", "video", "file", "audio", "sticker"] as const).map(
          (kind) => (
            <SharedMediaGroup
              key={`${conversation.id}:${kind}`}
              conversationId={conversation.id}
              kind={kind}
            />
          ),
        )}
      </section>
      <section className="min-h-0 shrink-0 grow rounded-[28px] bg-[var(--selected)] px-5 py-5 text-[var(--ink)]">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">{"Thành viên"}</h3>
          <button
            aria-label={
              membersOpen
                ? "Ẩn danh sách thành viên"
                : "Hiện danh sách thành viên"
            }
            aria-expanded={membersOpen}
            onClick={() => setMembersOpen(!membersOpen)}
            className="grid size-7 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--brand-soft)]"
          >
            {membersOpen ? <X size={16} /> : <Users size={16} />}
          </button>
        </div>
        {membersOpen ? (
          <p className="text-[12px] leading-6 text-[var(--ink-muted)]">
            Danh sách thành viên sẽ xuất hiện khi connector đồng bộ dữ liệu hội
            thoại.
          </p>
        ) : (
          <p className="text-xs text-[var(--ink-muted)]">
            Danh sách đang thu gọn.
          </p>
        )}
      </section>
    </aside>
  );
}
