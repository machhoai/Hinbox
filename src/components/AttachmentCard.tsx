import { useEffect, useRef, useState } from "react";
import type { Message } from "../contracts";
import {
  richApi,
  mediaURL,
  attachmentPreviewURL,
  mediaThumbnailURL,
  saveMessageAttachment,
} from "../rich-api";
import {
  DocumentText,
  Archive,
  Document,
  Download,
  FolderOpen,
  Video,
} from "../icons";
import { errorText } from "../api";
import { EmojiText } from "./Emoji";
import { useVisibleMedia } from "../visible-media";
import { AttachmentThumbnail, MediaSkeleton } from "./AttachmentThumbnail";
type Attachment = NonNullable<Message["rich"]>["attachments"][number];
const button =
  "inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--selected)] px-3 text-xs text-[var(--ink)] hover:bg-[var(--brand-soft)] disabled:opacity-50";
export function AttachmentCard({
  file,
  download,
  compact = false,
  inheritBubbleRadius = false,
  conversationId,
}: {
  file: Attachment;
  download: () => Promise<void>;
  compact?: boolean;
  inheritBubbleRadius?: boolean;
  conversationId?: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const mounted = useRef(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [thumbnailAttempt, setThumbnailAttempt] = useState(0);
  const [failedThumbnail, setFailedThumbnail] = useState<string>();
  const previewOpen = showOriginal && file.state === "ready" && !!file.fileId;
  useEffect(() => {
    if (previewOpen) dialog.current?.showModal();
  }, [previewOpen]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const isFile = file.kind === "file";
  const isImage = file.kind === "image" || file.kind === "sticker";
  const isVideo = file.kind === "video";
  const frameSize =
    file.kind === "sticker"
      ? "aspect-square w-32"
      : isVideo
        ? "aspect-video w-80"
        : "aspect-[4/3] w-80";
  const radius = inheritBubbleRadius ? "rounded-[inherit]" : "rounded-lg";
  const frame = `relative max-w-full overflow-hidden ${radius} ${frameSize}`;
  const providerPreview = attachmentPreviewURL(file);
  const thumbnailSrc =
    isImage &&
    file.kind !== "sticker" &&
    providerPreview &&
    failedThumbnail === providerPreview &&
    file.fileId
      ? mediaThumbnailURL(file.fileId, file.id)
      : providerPreview;
  const pendingPreview =
    file.state !== "ready" &&
    file.preview &&
    ["pending", "downloading"].includes(file.preview.state)
      ? file.preview
      : undefined;
  const previewHasPriority =
    !!pendingPreview ||
    (!!providerPreview && failedThumbnail !== providerPreview);
  const visibleRef = useVisibleMedia(
    conversationId,
    pendingPreview?.id ?? file.id,
    pendingPreview
      ? pendingPreview.state === "pending"
      : !previewHasPriority &&
          file.state === "pending" &&
          (isImage ||
            file.kind === "audio" ||
            (isFile && /\.bin$/i.test(file.name))),
    true,
    !!pendingPreview || file.kind === "sticker",
  );
  async function requestDownload(openImage = false) {
    setError("");
    setBusy(true);
    if (openImage) setShowOriginal(true);
    try {
      await download();
    } catch (e) {
      if (mounted.current) {
        setError(errorText(e));
        if (openImage) setShowOriginal(false);
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function save() {
    setError("");
    setBusy(true);
    try {
      await saveMessageAttachment(file, download, () => mounted.current);
    } catch (e) {
      if (mounted.current) setError(errorText(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
  const Icon = ["zip", "rar", "7z", "tar", "gz"].includes(extension)
    ? Archive
    : [
          "pdf",
          "txt",
          "doc",
          "docx",
          "xls",
          "xlsx",
          "csv",
          "ppt",
          "pptx",
        ].includes(extension)
      ? DocumentText
      : Document;
  return (
    <div
      ref={visibleRef}
      data-attachment-id={file.id}
      className={`max-w-full overflow-hidden ${inheritBubbleRadius ? "rounded-[inherit]" : "rounded-xl"} text-[var(--ink)] ${compact && !isFile ? "" : "bg-[var(--surface)] p-2"}`}
    >
      {isFile ? (
        <div className="flex items-center gap-3">
          <span className="relative grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
            <Icon size={28} />
            <span className="absolute -bottom-1 rounded bg-[var(--selected)] px-1 text-[9px] font-bold uppercase">
              {extension.slice(0, 5) || "FILE"}
            </span>
          </span>
          <div className="min-w-40">
            <p className="break-all text-xs font-medium">
              <EmojiText text={file.name} />
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {file.size !== null
                ? `${(file.size / 1024).toFixed(0)} KB`
                : "Tệp đính kèm"}
            </p>
          </div>
        </div>
      ) : (file.state === "ready" && file.fileId) ||
        thumbnailSrc ||
        (isVideo && pendingPreview) ? (
        <>
          {isImage && thumbnailSrc ? (
            <>
              <button
                aria-label={`Mở ảnh ${file.name}`}
                disabled={busy || file.state === "downloading"}
                onClick={() => {
                  if (file.state === "ready") setShowOriginal(true);
                  else void requestDownload(true);
                }}
                className={`${frame} block`}
              >
                <AttachmentThumbnail
                  key={`${thumbnailSrc}:${thumbnailAttempt}`}
                  className="size-full object-contain"
                  src={thumbnailSrc}
                  onError={() => setFailedThumbnail(thumbnailSrc)}
                />
              </button>
              {failedThumbnail === thumbnailSrc ? (
                <button
                  className={`${button} mt-2`}
                  onClick={() => {
                    setFailedThumbnail(undefined);
                    setThumbnailAttempt((attempt) => attempt + 1);
                  }}
                >
                  Thử tải lại ảnh xem trước
                </button>
              ) : null}
              {previewOpen ? (
                <dialog
                  ref={dialog}
                  aria-label={file.name}
                  onClose={() => setShowOriginal(false)}
                  className="m-auto max-h-[90vh] max-w-[90vw] rounded-2xl bg-[var(--surface)] p-4 text-[var(--ink)] backdrop:bg-black/70"
                >
                  <form method="dialog">
                    <button autoFocus className={`${button} mb-3`}>
                      Đóng ảnh
                    </button>
                  </form>
                  <img
                    className="max-h-[75vh] object-contain"
                    src={mediaURL(file.fileId!)}
                    alt={file.name}
                    decoding="async"
                  />
                </dialog>
              ) : null}
            </>
          ) : null}
          {isVideo && file.state === "ready" && file.fileId ? (
            <video
              className={`${frame} block bg-black object-contain`}
              src={mediaURL(file.fileId)}
              poster={thumbnailSrc}
              controls
              preload="none"
              aria-label={file.name}
            >
              <track kind="captions" />
            </video>
          ) : isVideo ? (
            <button
              aria-label="Tải video"
              disabled={busy || file.state === "downloading"}
              onClick={() => void requestDownload()}
              className={`${frame} grid place-items-center`}
            >
              {thumbnailSrc ? (
                <AttachmentThumbnail
                  src={thumbnailSrc}
                  className="size-full object-contain"
                />
              ) : (
                <MediaSkeleton />
              )}
              <span className="pointer-events-none absolute grid size-11 place-items-center rounded-full bg-black/60 text-white">
                <Video aria-hidden="true" size={20} />
              </span>
            </button>
          ) : null}
          {file.kind === "audio" && file.fileId ? (
            <audio
              className="max-w-full"
              src={mediaURL(file.fileId)}
              controls
              preload="none"
              aria-label={file.name}
            />
          ) : null}
        </>
      ) : (
        <div
          className={`${isImage || isVideo ? frame : `relative min-h-14 w-72 max-w-full ${radius}`} grid place-items-center bg-[var(--surface)] p-2 text-xs text-[var(--ink-muted)]`}
        >
          {busy ||
          file.state === "downloading" ||
          (file.state === "pending" && (!isVideo || pendingPreview)) ? (
            <div role="status">
              <span className="sr-only">Đang chuẩn bị media…</span>
              <MediaSkeleton />
            </div>
          ) : file.state === "failed" ||
            (isVideo && file.state === "pending") ? (
            <button
              className={`${button} min-h-11`}
              onClick={() => void requestDownload()}
            >
              {isVideo ? <Video size={16} aria-hidden="true" /> : null}
              {file.state === "failed" ? "Thử tải lại" : "Tải video"}
            </button>
          ) : (
            <span>Media không khả dụng</span>
          )}
        </div>
      )}
      {!compact && (isFile || file.state === "ready") ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            disabled={busy}
            className={button}
            onClick={() => void save()}
          >
            <Download size={14} />
            {busy ? "Đang tải…" : "Tải về"}
          </button>
          <button
            disabled={file.state !== "ready"}
            className={button}
            onClick={() =>
              void richApi.reveal(file.id).catch((e) => setError(errorText(e)))
            }
          >
            <FolderOpen size={14} />
            Hiển thị trong thư mục
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-xs">
          {error}
        </p>
      ) : null}
      {file.state === "failed" && file.errorCode ? (
        <p role="alert" className="mt-2 text-xs">
          {errorText({ code: file.errorCode })}
        </p>
      ) : null}
    </div>
  );
}
