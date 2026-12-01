import { memo, useEffect, useState } from "react";
import { X, Users } from "../icons";
import type { Conversation } from "../contracts";
import { Avatar } from "./DesignSystem";
import { EmojiText } from "./Emoji";
import { SharedMediaGroup } from "./SharedMediaGroup";
import { api } from "../api";
import { watchDatabase } from "../database-updates";
import { retainData } from "../poll-data";
export const ConversationInfo = memo(function ConversationInfo({
  conversation,
  onClose,
}: {
  conversation: Conversation;
  onClose: () => void;
}) {
  const [membersOpen, setMembersOpen] = useState(true);
  return (
    <aside
      aria-label="Thông tin hội thoại"
      className="flex min-h-0 w-[280px] shrink-0 flex-col gap-2 overflow-hidden max-[1179px]:absolute max-[1179px]:inset-y-1 max-[1179px]:right-1 max-[1179px]:z-30 max-[1179px]:rounded-[28px] max-[1179px]:bg-[var(--glass-rail)] max-[1179px]:p-1 max-[1179px]:shadow-2xl"
    >
      <section className="flex min-h-0 flex-1 flex-col rounded-[28px] bg-[var(--surface-raised)] px-5 pb-3 pt-5 text-[var(--ink)]">
        <header className="mb-4 flex shrink-0 items-center justify-between gap-2">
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
        <div className="mb-5 flex shrink-0 items-center gap-3">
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
        <h3 className="mb-2 shrink-0 text-[13px] font-bold">Nội dung đã chia sẻ</h3>
        <div
          role="region"
          aria-label="Nội dung đã chia sẻ"
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          {(["image", "video", "file", "audio", "sticker"] as const).map(
            (kind) => (
              <SharedMediaGroup
                key={`${conversation.id}:${kind}`}
                conversationId={conversation.id}
                kind={kind}
              />
            ),
          )}
        </div>
      </section>
      <section
        aria-label="Thành viên"
        className={`flex min-h-0 shrink-0 flex-col rounded-[28px] bg-[var(--selected)] px-5 py-3 text-[var(--ink)] ${membersOpen ? "basis-[clamp(10rem,38%,21rem)]" : ""}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">Thành viên</h3>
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
          <ConversationMembers
            key={conversation.id}
            conversationId={conversation.id}
          />
        ) : null}
      </section>
    </aside>
  );
});

function ConversationMembers({ conversationId }: { conversationId: string }) {
  const [members, setMembers] = useState<Awaited<
    ReturnType<typeof api.conversationMembers>
  > | null>(null);
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const stop = watchDatabase(async () => {
      try {
        const rows = await api.conversationMembers(conversationId);
        if (active) {
          setMembers((current) => retainData(current, rows));
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
        return true;
      }
    });
    return () => {
      active = false;
      stop();
    };
  }, [conversationId]);
  const term = query.trim().toLocaleLowerCase("vi");
  const matches = members?.filter((member) =>
    [member.name, member.profileName].some((name) =>
      name.toLocaleLowerCase("vi").includes(term),
    ),
  );
  return (
    <div
      aria-busy={members === null && !failed}
      className="mt-2 flex min-h-0 flex-1 flex-col gap-2 text-sm"
    >
      {!!members?.length && (
        <label className="block shrink-0 text-[var(--ink-muted)]">
          Tìm thành viên
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl bg-[var(--surface)] px-3 text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
          />
        </label>
      )}
      {matches?.length ? (
        <ul
          aria-label="Thành viên đã đồng bộ"
          tabIndex={0}
          className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          {matches.map((member) => (
            <li key={member.sourceId} className="break-words px-1 py-1">
              <EmojiText text={member.name} />
              {member.profileName && member.profileName !== member.name && (
                <p className="text-xs text-[var(--ink-muted)]">
                  <EmojiText text={member.profileName} />
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : members === null && !failed ? (
        <div aria-hidden="true" className="h-5 w-2/3 rounded-md bg-[var(--surface)]" />
      ) : (
        <p role="status" className="text-[var(--ink-muted)]">
          {failed
            ? "Chưa đọc được thành viên đã lưu."
            : members?.length
              ? "Không có thành viên khớp tên."
              : "Chưa có thành viên được đồng bộ."}
        </p>
      )}
    </div>
  );
}
