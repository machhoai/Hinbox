import { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { errorText } from "../api";
import { EmojiText } from "./Emoji";
const threadSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      count: z.number(),
      time: z.number(),
    }),
  ),
  hasMore: z.boolean(),
});
const messageSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      time: z.number(),
      selfSent: z.boolean(),
      sender: z.string(),
      body: z.string(),
      type: z.string(),
      reason: z.string(),
      media: z.array(
        z.object({
          name: z.string(),
          kind: z.string(),
          size: z.number().nullable(),
        }),
      ),
    }),
  ),
  hasMore: z.boolean(),
});
const button =
  "min-h-10 rounded-xl bg-[var(--selected)] px-3 py-2 text-xs hover:bg-[var(--brand-soft)] disabled:opacity-40";
export function MobileArchive() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [threads, setThreads] = useState<z.infer<typeof threadSchema> | null>(
    null,
  );
  const [messages, setMessages] = useState<z.infer<
    typeof messageSchema
  > | null>(null);
  const [thread, setThread] = useState<string | null>(null);
  const [offset, setOffset] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function load(id: string | null, next: number) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await invoke("get_mobile_archive", {
        version: 1,
        threadId: id,
        offset: next,
      });
      if (id) setMessages(messageSchema.parse(result));
      else {
        setThreads(threadSchema.parse(result));
        setMessages(null);
      }
      setThread(id);
      setOffset(next);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className={button}
        onClick={() => {
          dialog.current?.showModal();
          void load(null, 0);
        }}
      >
        Xem kho lịch sử điện thoại
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="mobile-archive-title"
        className="m-auto max-h-[85vh] w-[min(90vw,760px)] rounded-2xl border-0 bg-[var(--surface)] p-5 text-[var(--ink)] shadow-2xl backdrop:bg-black/50"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="mobile-archive-title" className="text-lg font-semibold">
            Lịch sử điện thoại · chỉ đọc
          </h2>
          <button className={button} onClick={() => dialog.current?.close()}>
            Đóng
          </button>
        </div>
        <p className="my-3 text-xs leading-5 text-[var(--ink-muted)]">
          Các hội thoại này chưa xác minh được danh tính trên Zalo. Mã rút gọn
          chỉ để phân biệt trong kho; tệp đính kèm hiện mới có tham chiếu, chưa
          có dữ liệu để mở.
        </p>
        {error ? (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
        {busy ? <p role="status">Đang tải lịch sử…</p> : null}
        {thread ? (
          <button
            className={button}
            disabled={busy}
            onClick={() => void load(null, 0)}
          >
            Danh sách hội thoại
          </button>
        ) : null}
        <div className="mt-3 max-h-[52vh] space-y-2 overflow-y-auto">
          {thread
            ? messages?.items.map((m) => (
                <article
                  key={m.id}
                  className={`rounded-xl bg-[var(--selected)] p-3 ${m.selfSent ? "ml-8" : "mr-8"}`}
                >
                  <p className="mb-1 text-xs text-[var(--ink-muted)]">
                    <EmojiText text={m.sender} /> ·{" "}
                    {m.time
                      ? new Date(m.time).toLocaleString("vi-VN")
                      : "Chưa rõ thời gian"}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-sm">
                    <EmojiText text={m.body} />
                  </p>
                  {m.media.map((a, i) => (
                    <p
                      key={i}
                      className="mt-1 break-words text-xs text-[var(--ink-muted)]"
                    >
                      {a.name} · chưa tải tệp
                    </p>
                  ))}
                </article>
              ))
            : threads?.items.map((t) => (
                <button
                  key={t.id}
                  disabled={busy}
                  className="flex min-h-14 w-full items-center justify-between rounded-xl bg-[var(--selected)] p-3 text-left hover:bg-[var(--brand-soft)]"
                  onClick={() => void load(t.id, 0)}
                >
                  <span>
                    {t.kind === "group" ? "Nhóm" : "Hội thoại"} ·{" "}
                    {t.id.slice(0, 8)}
                  </span>
                  <span className="text-xs text-[var(--ink-muted)]">
                    {t.count.toLocaleString("vi-VN")} bản ghi
                  </span>
                </button>
              ))}
          {!busy && (thread ? messages : threads)?.items.length === 0 ? (
            <p className="py-6 text-sm text-[var(--ink-muted)]">
              Chưa có dữ liệu trong kho.
            </p>
          ) : null}
        </div>
        <div className="mt-3 flex gap-2">
          <button
            className={button}
            disabled={busy || offset === 0}
            onClick={() =>
              void load(thread, Math.max(0, offset - (thread ? 100 : 50)))
            }
          >
            Trang trước
          </button>
          <button
            className={button}
            disabled={busy || !(thread ? messages : threads)?.hasMore}
            onClick={() => void load(thread, offset + (thread ? 100 : 50))}
          >
            Trang tiếp
          </button>
        </div>
      </dialog>
    </>
  );
}
