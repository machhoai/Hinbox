import { useEffect, useRef, useState } from "react";
import { useVisibleMedia } from "../visible-media";
import { watchDatabase } from "../database-updates";
import { retainRows } from "../poll-data";
import { api } from "../api";
import type { Message } from "../contracts";
import { attachmentPreviewURL, mediaURL, richApi } from "../rich-api";
import { Image, Video, Files, Music, Sticker, ChevronDown, X } from "../icons";
import { EmojiText } from "./Emoji";
import { AttachmentThumbnail, MediaSkeleton } from "./AttachmentThumbnail";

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
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [videoRequest, setVideoRequest] = useState<string>();
  const [videoError, setVideoError] = useState<string>();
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
      setLoaded(true);
      setRows((current) => {
        const merged = new Map(current.map((m) => [m.id, m]));
        for (const message of page) merged.set(message.id, message);
        return retainRows(
          current,
          [...merged.values()].sort(
            (a, b) => b.sourceTime - a.sourceTime || b.id.localeCompare(a.id),
          ),
        );
      });
      if (older || cursor.current === null) {
        cursor.current = page[0]?.id ?? cursor.current;
        ended.current = page.length < 100;
      } else if (page.length === 100) {
        // An ongoing history sync can add older media after a previous end page.
        ended.current = false;
      }
      // Older loaded pages also need their thumbnails refreshed after a download.
      if (!older) {
        const pageIds = new Set(page.map((m) => m.id));
        const waiting = rowsRef.current
          .filter((m) => !pageIds.has(m.id))
          .flatMap((m) =>
            (m.rich?.attachments ?? [])
              .filter((a) => a.kind === kind)
              .flatMap((a) => (a.preview ? [a, a.preview] : [a]))
              .filter((a) => ["pending", "downloading"].includes(a.state)),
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
                      attachments: m.rich.attachments.map((a) => ({
                        ...a,
                        ...updates.get(a.id),
                        preview: a.preview
                          ? { ...a.preview, ...updates.get(a.preview.id) }
                          : undefined,
                      })),
                    },
                  }
                : m,
            ),
          );
      }
      if (token === generation.current) setError(false);
      return true;
    } catch {
      if (token === generation.current) setError(true);
      return false;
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
    return watchDatabase(async () => {
      // Retry a refresh skipped while the user loads an older page.
      return loading.current || (await loadRef.current(false)) === false;
    });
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
      loaded &&
      !busy &&
      !error &&
      node &&
      node.clientHeight > 0 &&
      node.scrollHeight <= node.clientHeight + 1 &&
      !ended.current
    )
      void loadRef.current(true);
  }, [open, loaded, busy, error, revision]);
  const items = rows.flatMap((m) =>
    m.rich?.recalled
      ? []
      : (m.rich?.attachments ?? [])
          .filter((a) => a.kind === kind && a.state !== "recalled")
          .map((file) => ({ file, messageId: m.id })),
  );
  const initialLoading = !loaded && (!error || busy);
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
          aria-busy={initialLoading}
          onScroll={(event) => {
            const node = event.currentTarget;
            if (node.scrollHeight - node.scrollTop - node.clientHeight < 64)
              void load(true);
          }}
          className={`max-h-56 overflow-y-auto pb-3 pt-1 ${kind === "file" ? "space-y-2" : "grid grid-cols-3 gap-2"}`}
        >
          {items.map(({ file, messageId }) => {
            const src = attachmentPreviewURL(file);
            const pendingPreview =
              file.state !== "ready" &&
              file.preview &&
              ["pending", "downloading"].includes(file.preview.state)
                ? file.preview
                : undefined;
            const pending = pendingPreview
              ? pendingPreview.state === "pending"
              : !src &&
                kind !== "file" &&
                kind !== "video" &&
                file.state === "pending";
            return (
              <MediaTile
                key={file.id}
                conversationId={conversationId}
                attachmentId={pendingPreview?.id ?? file.id}
                pending={open && pending}
                lightweight={!!pendingPreview || kind === "sticker"}
              >
                <button
                  aria-label={file.name}
                  aria-busy={
                    file.state === "downloading" ||
                    videoRequest === file.id ||
                    !!pendingPreview ||
                    pending
                  }
                  disabled={
                    kind === "video" &&
                    file.state !== "ready" &&
                    (file.state === "downloading" || videoRequest !== undefined)
                  }
                  title={
                    kind === "video" && file.state === "failed"
                      ? "Thử tải lại video"
                      : kind === "video" && file.state === "pending"
                        ? "Tải video"
                        : undefined
                  }
                  onClick={() => {
                    if (
                      kind !== "file" &&
                      file.state === "ready" &&
                      file.fileId
                    ) {
                      setPreview(file);
                      return;
                    }
                    if (
                      kind === "video" &&
                      ["pending", "failed"].includes(file.state)
                    ) {
                      setVideoError(undefined);
                      setVideoRequest(file.id);
                      void richApi
                        .queue(conversationId, "download", file.id, "")
                        .catch(() => setVideoError(file.id))
                        .finally(() =>
                          setVideoRequest((id) =>
                            id === file.id ? undefined : id,
                          ),
                        );
                      return;
                    }
                    document
                      .getElementById(`message-${messageId}`)
                      ?.scrollIntoView({ block: "center", behavior: "smooth" });
                  }}
                  className={`relative flex w-full items-center justify-center overflow-hidden rounded-xl bg-[var(--surface)] text-xs hover:bg-[var(--selected)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${kind === "file" ? "gap-2 p-2 text-left" : "aspect-square"}`}
                >
                  {src ? (
                    <AttachmentThumbnail
                      className={`size-full ${kind === "sticker" ? "object-contain p-1" : "object-cover"}`}
                      src={src}
                    />
                  ) : pendingPreview ||
                    file.state === "downloading" ||
                    videoRequest === file.id ||
                    pending ? (
                    <MediaSkeleton />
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
                {videoError === file.id ? (
                  <p role="alert" className="text-xs text-[var(--danger)]">
                    Không tải được video. Bấm để thử lại.
                  </p>
                ) : null}
              </MediaTile>
            );
          })}
          {initialLoading && kind !== "file" ? (
            [0, 1, 2].map((slot) => (
              <li
                key={slot}
                aria-hidden="true"
                className="relative aspect-square rounded-xl"
              >
                <MediaSkeleton />
              </li>
            ))
          ) : initialLoading ? (
            <li
              aria-hidden="true"
              className="col-span-full flex h-8 items-center"
            >
              <span className="h-3 w-2/3 rounded-full bg-[var(--selected)]" />
            </li>
          ) : error ? (
            <li className="col-span-full">
              <button
                disabled={busy}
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
              preload="none"
              aria-label={preview.name}
              className="max-h-[75vh] max-w-full"
            >
              <track kind="captions" />
            </video>
          ) : preview.kind === "audio" ? (
            <audio
              src={mediaURL(preview.fileId)}
              controls
              preload="none"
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

function MediaTile({
  conversationId,
  attachmentId,
  pending,
  lightweight,
  children,
}: {
  conversationId: string;
  attachmentId: string;
  pending: boolean;
  lightweight: boolean;
  children: React.ReactNode;
}) {
  const ref = useVisibleMedia(
    conversationId,
    attachmentId,
    pending,
    false,
    lightweight,
  );
  return <li ref={ref}>{children}</li>;
}
