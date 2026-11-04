import { useEffect, useState } from "react";
import {
  X,
  Image,
  Video,
  Files,
  Music,
  Sticker,
  ChevronDown,
  Users,
} from "../icons";
import type { Conversation, Message } from "../contracts";
import { api } from "../api";
import { mediaURL } from "../rich-api";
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
  const [media, setMedia] = useState<{
    conversationId: string;
    rows: Message[];
    error: boolean;
  } | null>(null);
  useEffect(() => {
    if (preview || conversation.fixture) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const rows = await api.messages(conversation.id);
        if (active)
          setMedia({ conversationId: conversation.id, rows, error: false });
      } catch {
        if (active)
          setMedia((current) => ({
            conversationId: conversation.id,
            rows:
              current?.conversationId === conversation.id ? current.rows : [],
            error: true,
          }));
      } finally {
        if (active) timer = setTimeout(() => void refresh(), 4000);
      }
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [conversation.id, conversation.fixture, preview]);
  const items =
    media?.conversationId === conversation.id
      ? media.rows.flatMap((message) =>
          message.rich?.recalled
            ? []
            : (message.rich?.attachments ?? []).map((file) => ({
                file,
                messageId: message.id,
              })),
        )
      : [];
  const members =
    conversation.kind === "group"
      ? previewMembers
      : [{ name: conversation.title }, { name: "Bạn" }];
  const groups = [
    {
      name: "ảnh",
      Icon: Image,
      kind: "image",
      count: preview ? 2 : items.filter((x) => x.file.kind === "image").length,
    },
    {
      name: "video",
      Icon: Video,
      kind: "video",
      count: items.filter((x) => x.file.kind === "video").length,
    },
    {
      name: "tệp",
      Icon: Files,
      kind: "file",
      count: items.filter((x) => x.file.kind === "file").length,
    },
    {
      name: "âm thanh",
      Icon: Music,
      kind: "audio",
      count: preview ? 1 : items.filter((x) => x.file.kind === "audio").length,
    },
    {
      name: "nhãn dán",
      Icon: Sticker,
      kind: "sticker",
      count: items.filter((x) => x.file.kind === "sticker").length,
    },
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
            Media trong tối đa 100 tin gần nhất đã tải. Chọn tệp để đi tới tin
            nhắn và tải hoặc lưu.
          </p>
        ) : null}
        {media?.conversationId === conversation.id && media.error ? (
          <p role="alert" className="text-xs">
            Chưa đọc được danh sách media. Đang thử lại…
          </p>
        ) : null}
        {groups.map(({ name, Icon, count, kind }, index) => (
          <details key={name} open={index === 0} className="group">
            <summary className="flex min-h-12 items-center gap-3 text-[13px]">
              <Icon size={20} />
              <span className="flex-1">{`${count} ${name}`}</span>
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
              ) : !preview && count ? (
                <ul className="max-h-56 space-y-2 overflow-y-auto">
                  {items
                    .filter((x) => x.file.kind === kind)
                    .map(({ file, messageId }) => (
                      <li key={file.id}>
                        <button
                          onClick={() =>
                            document
                              .getElementById(`message-${messageId}`)
                              ?.scrollIntoView({
                                block: "center",
                                behavior: "smooth",
                              })
                          }
                          className="flex w-full items-center gap-2 rounded-xl bg-[var(--surface)] p-2 text-left text-xs hover:bg-[var(--selected)]"
                        >
                          {kind === "image" &&
                          file.state === "ready" &&
                          file.fileId ? (
                            <img
                              className="size-12 rounded-lg object-cover"
                              src={mediaURL(file.fileId)}
                              alt=""
                              loading="lazy"
                            />
                          ) : null}
                          <span className="min-w-0 flex-1 break-all">
                            {file.name}
                            <span className="mt-1 block text-[var(--ink-subtle)]">
                              {file.state === "ready"
                                ? "Đã tải"
                                : file.state === "failed"
                                  ? "Tải lỗi"
                                  : file.state === "downloading"
                                    ? "Đang tải…"
                                    : "Chưa tải"}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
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
