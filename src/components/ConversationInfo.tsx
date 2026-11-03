import { useState } from "react";
import {
  X,
  Image,
  Video,
  Files,
  Music,
  Link,
  Mic,
  ChevronDown,
  Users,
} from "lucide-react";
import type { Conversation } from "../contracts";
import { Avatar } from "./DesignSystem";
import { MediaPreview } from "./SharedMedia";
import { previewMembers } from "../demo";
export function ConversationInfo({
  conversation,
  preview,
  onClose,
  overlay = false,
}: {
  conversation: Conversation;
  preview: boolean;
  onClose: () => void;
  overlay?: boolean;
}) {
  const [membersOpen, setMembersOpen] = useState(true);
  const members =
    conversation.kind === "group"
      ? previewMembers
      : [{ name: conversation.title }, { name: "Bạn" }];
  const groups = [
    { name: "ảnh", Icon: Image, count: preview ? 2 : 0 },
    { name: "video", Icon: Video, count: 0 },
    { name: "tệp", Icon: Files, count: 0 },
    { name: "âm thanh", Icon: Music, count: preview ? 1 : 0 },
    { name: "liên kết", Icon: Link, count: 0 },
    { name: "tin thoại", Icon: Mic, count: 0 },
  ];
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
        <h3 className="mb-2 text-[13px] font-bold">Nội dung đã chia sẻ</h3>
        {!preview ? (
          <p className="mb-2 text-[11px] leading-5 text-[var(--ink-subtle)]">
            Phần lịch sử đã tải. Media chưa được đồng bộ vào app.
          </p>
        ) : null}
        {groups.map(({ name, Icon, count }, index) => (
          <details key={name} open={index === 0} className="group">
            <summary className="flex min-h-12 items-center gap-3 text-[13px]">
              <Icon size={20} />
              <span className="flex-1">
                {preview
                  ? `${count} ${name}`
                  : name.charAt(0).toUpperCase() + name.slice(1)}
              </span>
              <ChevronDown
                size={16}
                className="text-[var(--ink-muted)] transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="pb-3 pt-1">
              {preview && index === 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  <MediaPreview variant={0} compact />
                  <MediaPreview variant={1} compact />
                </div>
              ) : (
                <p className="rounded-[12px] bg-[var(--surface)] px-3 py-2 text-[11px] leading-5 text-[var(--ink-subtle)]">
                  {count
                    ? "Có thể nghe mẫu trong khung trò chuyện."
                    : "Chưa có nội dung trong mục này."}
                </p>
              )}
            </div>
          </details>
        ))}
      </section>
      <section className="min-h-0 shrink-0 grow rounded-[28px] bg-[var(--selected)] px-5 py-5 text-[var(--ink)]">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">
            {preview ? `${members.length} thành viên mẫu` : "Thành viên"}
          </h3>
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
          preview ? (
            <ul className="space-y-4">
              {members.map((member) => (
                <li key={member.name} className="flex items-center gap-3">
                  <Avatar name={member.name} size="small" illustrated />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                    {member.name}
                  </span>
                  {"role" in member && member.role ? (
                    <span className="max-w-14 text-right text-[10px] text-[var(--ink-muted)]">
                      {member.role}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] leading-6 text-[var(--ink-muted)]">
              Danh sách thành viên sẽ xuất hiện khi connector đồng bộ dữ liệu
              hội thoại.
            </p>
          )
        ) : (
          <p className="text-xs text-[var(--ink-muted)]">
            Danh sách đang thu gọn.
          </p>
        )}
      </section>
    </aside>
  );
}
