import { useEffect, useRef, useState } from "react";
import type { Message } from "../contracts";
import {
  richApi,
  mediaURL,
  mediaThumbnailURL,
  saveMessageAttachment,
} from "../rich-api";
import {
  DocumentText,
  Archive,
  Document,
  Download,
  FolderOpen,
  CloudDownload,
} from "../icons";
import { errorText } from "../api";
import { EmojiText } from "./Emoji";
import { useVisibleMedia } from "../visible-media";
import { AttachmentThumbnail } from "./AttachmentThumbnail";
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
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const previewOpen =
    file.state === "ready" &&
    previewFileId !== null &&
    previewFileId === file.fileId;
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
  const visibleRef = useVisibleMedia(
    conversationId,
    file.id,
    file.state === "pending" &&
      (["image", "video", "audio", "sticker"].includes(file.kind) ||
        (isFile && /\.bin$/i.test(file.name))),
    true,
  );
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
      ) : file.state === "ready" && file.fileId ? (
        <>
          {file.kind === "image" || file.kind === "sticker" ? (
            <>
              <button
                aria-label={`Mở ảnh ${file.name}`}
                onClick={() => setPreviewFileId(file.fileId)}
                className="block w-full rounded-[inherit]"
              >
                <AttachmentThumbnail
                  className={`max-h-80 w-full object-contain ${inheritBubbleRadius ? "rounded-[inherit]" : "rounded-lg"}`}
                  src={mediaThumbnailURL(file.fileId, file.id)}
                />
              </button>
              {previewOpen ? (
                <dialog
                  ref={dialog}
                  aria-label={file.name}
                  onClose={() => setPreviewFileId(null)}
                  className="m-auto max-h-[90vh] max-w-[90vw] rounded-2xl bg-[var(--surface)] p-4 text-[var(--ink)] backdrop:bg-black/70"
                >
                  <form method="dialog">
                    <button autoFocus className={`${button} mb-3`}>
                      Đóng ảnh
                    </button>
                  </form>
                  <img
                    className="max-h-[75vh] object-contain"
                    src={mediaURL(file.fileId)}
                    alt={file.name}
                    decoding="async"
                  />
                </dialog>
              ) : null}
            </>
          ) : null}
          {file.kind === "video" ? (
            <video
              className={`max-h-80 w-full ${inheritBubbleRadius ? "rounded-[inherit]" : "rounded-lg"}`}
              src={mediaURL(file.fileId)}
              controls
              preload="none"
              aria-label={file.name}
            >
              <track kind="captions" />
            </video>
          ) : null}
          {file.kind === "audio" ? (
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
          role="status"
          className={`grid min-h-20 min-w-40 place-items-center gap-2 ${inheritBubbleRadius ? "rounded-[inherit]" : "rounded-lg"} bg-[var(--brand-soft)] p-4 text-xs text-[var(--ink-muted)]`}
        >
          <CloudDownload size={22} />
          {file.state === "failed"
            ? "Không tải được media"
            : "Đang chuẩn bị media…"}
          {file.state === "failed" ? (
            <button
              className={button}
              onClick={() =>
                void download().catch((e) => setError(errorText(e)))
              }
            >
              Thử tải lại
            </button>
          ) : null}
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
      {file.errorCode === "disk_full" ? (
        <p role="alert" className="mt-2 text-xs">
          Ổ đĩa đã đầy. Giải phóng dung lượng rồi thử tải lại.
        </p>
      ) : null}
    </div>
  );
}
