import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { Message } from "../contracts";
import { mediaURL, richApi } from "../rich-api";
import { Image, Video, Files, Music, Sticker, ChevronDown, X } from "../icons";
import { EmojiText } from "./Emoji";

const kinds = {
  image: { label: "Ảnh", Icon: Image },
  video: { label: "Video", Icon: Video },
  file: { label: "Tệp", Icon: Files },
  audio: { label: "Âm thanh", Icon: Music },
  sticker: { label: "Nhãn dán", Icon: Sticker },
};
export type SharedMediaKind = keyof typeof kinds;

export function SharedMediaGroup({
  conversationId,
  kind,
}: {
  conversationId: string;
  kind: SharedMediaKind;
}) {
  const { label, Icon } = kinds[kind];
  const [open, setOpen] = useState(kind === "image");
  const [rows, setRows] = useState<Message[]>([]);
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [preview, setPreview] = useState<
    NonNullable<Message["rich"]>["attachments"][number] | null
  >(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (preview) dialog.current?.showModal();
  }, [preview]);
  const cursor = useRef<string | null>(null);
  const ended = useRef(false);
  const loading = useRef(false);
  const generation = useRef(0);
  const list = useRef<HTMLUListElement>(null);
  const [revision, setRevision] = useState(0);
  async function load(older: boolean) {
    if (loading.current || (older && ended.current)) return;
    loading.current = true;
    setBusy(true);
    const token = generation.current;
    try {
      const page = await api.sharedMediaPage(
        conversationId,
        kind,
        older ? cursor.current : null,
      );
      if (token !== generation.current) return;
      setRows((current) => {
        const merged = new Map(current.map((m) => [m.id, m]));
        for (const message of page) merged.set(message.id, message);
        return [...merged.values()].sort(
          (a, b) => b.sourceTime - a.sourceTime || b.id.localeCompare(a.id),
        );
      });
      if (older || cursor.current === null) {
        cursor.current = page[0]?.id ?? cursor.current;
        ended.current = page.length < 100;
      } else if (page.length === 100) {
        // An ongoing history sync can add older media after a previous end page.
        ended.current = false;
      }
      const pending = page
        .filter((m) =>
          m.rich?.attachments.some(
            (a) => a.kind === kind && a.state === "pending",
          ),
        )
        .map((m) => m.id);
      if (kind !== "file" && pending.length)
        await richApi.prepare(conversationId, pending);
      // Older loaded pages also need their thumbnails refreshed after a download.
      if (!older) {
        const pageIds = new Set(page.map((m) => m.id));
        const waiting = rowsRef.current
          .filter((m) => !pageIds.has(m.id))
          .flatMap((m) =>
            (m.rich?.attachments ?? []).filter(
              (a) =>
                a.kind === kind && ["pending", "downloading"].includes(a.state),
            ),
          )
          .slice(0, 100);
        const results = await Promise.allSettled(
          waiting.map((a) => richApi.attachment(a.id)),
        );
        if (token !== generation.current) return;
        const updates = new Map(
          results.flatMap((result) =>
            result.status === "fulfilled"
              ? [[result.value.id, result.value] as const]
              : [],
          ),
        );
        if (updates.size)
          setRows((current) =>
            current.map((m) =>
              m.rich
                ? {
                    ...m,
                    rich: {
                      ...m.rich,
                      attachments: m.rich.attachments.map(
                        (a) => updates.get(a.id) ?? a,
                      ),
                    },
                  }
                : m,
            ),
          );
      }
      if (token === generation.current) setError(false);
    } catch {
      if (token === generation.current) setError(true);
    } finally {
      if (token === generation.current) {
        loading.current = false;
        setBusy(false);
        setRevision((n) => n + 1);
      }
    }
  }
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  useEffect(() => {
    if (!open) return;
    void loadRef.current(false);
    const timer = setInterval(() => void loadRef.current(false), 4000);
    return () => clearInterval(timer);
  }, [open]);
  useEffect(
    () => () => {
      generation.current++;
      loading.current = false;
    },
    [],
  );
  useEffect(() => {
    const node = list.current;
    if (
      open &&
      !busy &&
      !error &&
      node &&
      node.scrollHeight <= node.clientHeight + 1 &&
      !ended.current
    )
      void loadRef.current(true);
  }, [open, busy, error, revision]);
  const items = rows.flatMap((m) =>
    m.rich?.recalled
      ? []
      : (m.rich?.attachments ?? [])
          .filter((a) => a.kind === kind && a.state !== "recalled")
          .map((file) => ({ file, messageId: m.id })),
  );
  return (
    <>
      <details
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
        className="group"
      >
        <summary className="flex min-h-12 cursor-pointer items-center gap-3 text-[13px]">
          <Icon size={20} />
          <span className="flex-1">{label}</span>
          <ChevronDown
            size={16}
            className="text-[var(--ink-muted)] transition-transform group-open:rotate-180"
          />
        </summary>
        <ul
          ref={list}
          aria-label={label}
          onScroll={(event) => {
            const node = event.currentTarget;
            if (node.scrollHeight - node.scrollTop - node.clientHeight < 64)
              void load(true);
          }}
          className={`max-h-56 overflow-y-auto pb-3 pt-1 ${kind === "file" ? "space-y-2" : "grid grid-cols-3 gap-2"}`}
        >
          {items.map(({ file, messageId }) => (
            <li key={file.id}>
              <button
                aria-label={file.name}
                onClick={() => {
                  if (
                    kind !== "file" &&
                    file.state === "ready" &&
                    file.fileId
                  ) {
                    setPreview(file);
                    return;
                  }
                  document
                    .getElementById(`message-${messageId}`)
                    ?.scrollIntoView({ block: "center", behavior: "smooth" });
                }}
                className={`relative flex w-full items-center justify-center overflow-hidden rounded-xl bg-[var(--surface)] text-xs hover:bg-[var(--selected)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${kind === "file" ? "gap-2 p-2 text-left" : "aspect-square"}`}
              >
                {(kind === "image" || kind === "sticker") &&
                file.state === "ready" &&
                file.fileId ? (
                  <img
                    className={`size-full ${kind === "sticker" ? "object-contain p-1" : "object-cover"}`}
                    src={mediaURL(file.fileId)}
                    alt=""
                    loading="lazy"
                  />
                ) : kind === "video" &&
                  file.state === "ready" &&
                  file.fileId ? (
                  <>
                    <video
                      className="pointer-events-none size-full object-cover"
                      src={mediaURL(file.fileId)}
                      preload="metadata"
                      muted
                      playsInline
                      aria-hidden="true"
                    />
                    <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/10 text-white">
                      <Video size={22} />
                    </span>
                  </>
                ) : (
                  <Icon
                    size={26}
                    className="shrink-0 text-[var(--ink-muted)]"
                  />
                )}
                {kind === "file" ? (
                  <span className="min-w-0 flex-1 break-all">
                    <EmojiText text={file.name} />
                  </span>
                ) : null}
              </button>
            </li>
          ))}
          {busy ? (
            <li
              role="status"
              className="col-span-full py-2 text-center text-xs text-[var(--ink-muted)]"
            >
              Đang tải…
            </li>
          ) : error ? (
            <li className="col-span-full">
              <button
                onClick={() => void load(cursor.current !== null)}
                className="w-full rounded-lg p-2 text-xs text-[var(--ink-muted)]"
              >
                Chưa tải được. Thử lại
              </button>
            </li>
          ) : !items.length ? (
            <li className="col-span-full py-2 text-xs text-[var(--ink-subtle)]">
              Chưa có nội dung trong mục này.
            </li>
          ) : null}
        </ul>
      </details>
      <dialog
        ref={dialog}
        aria-label="Xem media"
        onClose={() => setPreview(null)}
        className="m-auto max-h-[90vh] max-w-[90vw] rounded-2xl bg-[var(--surface-raised)] p-4 text-[var(--ink)] shadow-2xl backdrop:bg-black/60"
      >
        <form method="dialog" className="mb-3 flex justify-end">
          <button
            aria-label="Đóng xem media"
            className="grid size-9 place-items-center rounded-lg hover:bg-[var(--selected)]"
          >
            <X size={20} />
          </button>
        </form>
        {preview?.fileId ? (
          preview.kind === "video" ? (
            <video
              src={mediaURL(preview.fileId)}
              controls
              preload="metadata"
              aria-label={preview.name}
              className="max-h-[75vh] max-w-full"
            >
              <track kind="captions" />
            </video>
          ) : preview.kind === "audio" ? (
            <audio
              src={mediaURL(preview.fileId)}
              controls
              preload="metadata"
              aria-label={preview.name}
            />
          ) : (
            <img
              src={mediaURL(preview.fileId)}
              alt={preview.name}
              className="max-h-[75vh] max-w-full object-contain"
            />
          )
        ) : null}
      </dialog>
    </>
  );
}
