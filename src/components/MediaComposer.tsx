import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Bold from "lucide-react/icons/bold";
import Code from "lucide-react/icons/code";
import CodeXml from "lucide-react/icons/code-xml";
import Italic from "lucide-react/icons/italic";
import List from "lucide-react/icons/list";
import ListOrdered from "lucide-react/icons/list-ordered";
import Strikethrough from "lucide-react/icons/strikethrough";
import Type from "lucide-react/icons/type";
import {
  Paperclip,
  Mic,
  X,
  Image as ImageIcon,
  Document,
  Music,
  Video,
  Square,
} from "../icons";
import { errorText } from "../api";
import { richApi, inspectMedia, mediaURL, type StagedFile } from "../rich-api";
import type { ComposerFormat, TextFormat } from "../composer-format";
import { ComposerButton } from "./ComposerButton";
import { ZaloFormatTools } from "./ZaloFormatTools";
import type { ZaloCommand, ZaloToken } from "../zalo-format";

const formatTools = [
  { id: "bold", label: "In đậm", Icon: Bold },
  { id: "italic", label: "In nghiêng", Icon: Italic },
  { id: "strike", label: "Gạch ngang", Icon: Strikethrough },
  { id: "monospace", label: "Chữ đơn cách", Icon: Code },
  { id: "code", label: "Khối mã nhiều dòng", Icon: CodeXml },
  { id: "bullet", label: "Danh sách dấu đầu dòng", Icon: List },
  { id: "number", label: "Danh sách đánh số", Icon: ListOrdered },
] as const;

export function MediaComposer({
  disabled,
  files,
  onFilesChange,
  onBusyChange,
  onError,
  children,
  formatting,
}: {
  disabled: boolean;
  files: StagedFile[];
  onFilesChange: (update: (current: StagedFile[]) => StagedFile[]) => void;
  onBusyChange: (busy: boolean) => void;
  onError: (error: string) => void;
  children?: ReactNode;
  formatting?: {
    expanded: boolean;
    activeFormats: TextFormat[];
    disabled: boolean;
    onToggle: () => void;
    onFormat: (format: ComposerFormat) => void;
    zalo?: { active: ZaloToken[]; onFormat: (command: ZaloCommand) => void };
  };
}) {
  const [busy, setBusy] = useState(false),
    [recording, setRecording] = useState(false);
  const setFiles = onFilesChange;
  const formatToolsId = useId();
  const busyLock = useRef(false);
  function processing(value: boolean) {
    busyLock.current = value;
    setBusy(value);
    onBusyChange(value);
  }
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    mounted = useRef(true),
    cancelled = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelled.current = true;
      if (timer.current) clearTimeout(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  async function pick(imagesOnly = false) {
    if (busyLock.current || disabled) return;
    processing(true);
    try {
      const picked = await richApi.pick(imagesOnly);
      const result: StagedFile[] = [];
      for (const file of picked) {
        try {
          result.push(await inspectMedia(file));
        } catch {
          if (mounted.current)
            onError(
              `Không đọc được media “${file.name}”. Chọn tệp khác hoặc kiểm tra định dạng.`,
            );
        }
      }
      if (mounted.current)
        setFiles((current) => [...current, ...result].slice(0, 10));
    } catch (e) {
      if (mounted.current) onError(errorText(e));
    } finally {
      if (mounted.current) processing(false);
    }
  }
  async function start() {
    if (busyLock.current || disabled) return;
    try {
      processing(true);
      const mime = [
        "audio/mp4",
        "audio/webm;codecs=opus",
        "audio/ogg;codecs=opus",
      ].find((t) => MediaRecorder.isTypeSupported(t));
      if (!mime) throw Error("recording");
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      if (!mounted.current) {
        stream.current.getTracks().forEach((t) => t.stop());
        return;
      }
      cancelled.current = false;
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream.current, { mimeType: mime });
      recorder.current = r;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
        if (
          chunks.reduce((n, c) => n + c.size, 0) > 8 * 1024 * 1024 &&
          r.state === "recording"
        )
          r.stop();
      };
      r.onstop = () => {
        stream.current?.getTracks().forEach((t) => t.stop());
        if (timer.current) clearTimeout(timer.current);
        if (!mounted.current || cancelled.current) return;
        setRecording(false);
        processing(true);
        void richApi
          .stage(new Blob(chunks, { type: mime }))
          .then(inspectMedia)
          .then((file) => {
            if (mounted.current)
              setFiles((current) => [...current, file].slice(0, 10));
          })
          .catch((e) => {
            if (mounted.current) onError(errorText(e));
          })
          .finally(() => {
            if (mounted.current) processing(false);
          });
      };
      r.start(1000);
      setRecording(true);
      timer.current = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 120000);
    } catch {
      stream.current?.getTracks().forEach((t) => t.stop());
      if (mounted.current) {
        processing(false);
        onError("Không thể ghi âm. Kiểm tra quyền micro và thiết bị đầu vào.");
      }
    }
  }
  return (
    <>
      {files.length ? (
        <ul
          aria-label="Tệp chờ gửi"
          className="flex max-h-48 flex-wrap gap-2 overflow-y-auto py-2"
        >
          {files.map((file) => {
            const Icon =
              file.kind === "audio"
                ? Music
                : file.kind === "video"
                  ? Video
                  : Document;
            const kind =
              file.kind === "image"
                ? file.mime === "image/gif"
                  ? "GIF"
                  : "Ảnh"
                : file.kind === "audio"
                  ? "Âm thanh"
                  : file.kind === "video"
                    ? "Video"
                    : file.name.split(".").at(-1)?.toUpperCase() || "Tệp";
            const size =
              file.size >= 1024 * 1024
                ? `${(file.size / 1024 / 1024).toFixed(1)} MB`
                : file.size >= 1024
                  ? `${(file.size / 1024).toFixed(1)} KB`
                  : `${file.size} B`;
            return (
              <li
                key={file.id}
                className="flex min-w-0 max-w-full items-start gap-2 rounded-xl bg-[var(--surface)] p-2"
              >
                {file.kind === "image" ? (
                  <img
                    src={mediaURL(file.id)}
                    alt=""
                    className="size-12 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-[var(--selected)] text-[var(--brand)]">
                    <Icon size={24} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p
                    className="max-w-56 truncate text-xs font-medium"
                    title={file.name}
                  >
                    {file.name}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                    {kind} · {size}
                  </p>
                  {file.kind === "audio" ? (
                    <audio
                      src={mediaURL(file.id)}
                      controls
                      preload="metadata"
                      aria-label={`Nghe trước ${file.name}`}
                      className="mt-2 h-9 w-56 max-w-full"
                    />
                  ) : null}
                </div>
                <ComposerButton
                  type="button"
                  disabled={disabled || busy}
                  aria-label={`Bỏ ${file.name}`}
                  onClick={() =>
                    setFiles((current) =>
                      current.filter((f) => f.id !== file.id),
                    )
                  }
                  className="h-7! min-w-7! [&_svg]:size-3.5!"
                >
                  <X size={14} />
                </ComposerButton>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-1 pb-1 text-[var(--ink)]">
        {formatting && (
          <ComposerButton
            aria-label="Định dạng tin nhắn"
            title="Định dạng tin nhắn"
            aria-pressed={formatting.expanded}
            aria-controls={formatToolsId}
            disabled={formatting.disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={formatting.onToggle}
          >
            <Type aria-hidden="true" />
          </ComposerButton>
        )}
        {children}
        <ComposerButton
          type="button"
          aria-label="Thêm ảnh"
          title="Thêm ảnh"
          disabled={disabled || busy || recording || files.length >= 10}
          onClick={() => void pick(true)}
        >
          <ImageIcon size={19} />
        </ComposerButton>
        <ComposerButton
          type="button"
          aria-label="Thêm tệp"
          title="Thêm tệp"
          disabled={disabled || busy || recording || files.length >= 10}
          onClick={() => void pick()}
        >
          <Paperclip size={19} />
        </ComposerButton>
        <ComposerButton
          type="button"
          aria-label={recording ? "Dừng ghi âm" : "Ghi âm"}
          title={recording ? "Dừng ghi âm" : "Ghi âm"}
          disabled={
            disabled ||
            (busy && !recording) ||
            (!recording && files.length >= 10)
          }
          onClick={() => (recording ? recorder.current?.stop() : void start())}
          className={recording ? "text-[var(--danger)]!" : undefined}
        >
          {recording ? <Square size={18} /> : <Mic size={19} />}
        </ComposerButton>
        {recording ? (
          <ComposerButton
            type="button"
            aria-label="Hủy ghi âm"
            title="Hủy ghi âm"
            onClick={() => {
              cancelled.current = true;
              recorder.current?.stop();
              setRecording(false);
              processing(false);
            }}
          >
            <X size={17} />
          </ComposerButton>
        ) : null}
        {busy || recording ? (
          <span role="status" className="text-[11px] text-[var(--ink-muted)]">
            {recording ? "Đang ghi âm…" : "Đang xử lý…"}
          </span>
        ) : null}
      </div>
      {formatting && (
        <div id={formatToolsId} hidden={!formatting.expanded}>
          {formatting.expanded && (
            <div
              role="group"
              aria-label="Công cụ định dạng"
              className="flex flex-wrap gap-1 pb-2 pt-1"
            >
              {formatting.zalo ? (
                <ZaloFormatTools
                  {...formatting.zalo}
                  disabled={formatting.disabled}
                />
              ) : (
                formatTools.map(({ id, label, Icon }) => (
                  <ComposerButton
                    key={id}
                    aria-label={label}
                    title={label}
                    aria-pressed={
                      id === "bullet" || id === "number"
                        ? undefined
                        : formatting.activeFormats.includes(id)
                    }
                    aria-keyshortcuts={
                      id === "bold"
                        ? "Control+B"
                        : id === "italic"
                          ? "Control+I"
                          : undefined
                    }
                    disabled={formatting.disabled}
                    className="aria-pressed:outline-1 aria-pressed:outline-offset-[-1px] aria-pressed:outline-[var(--conversation-action,var(--brand))] aria-pressed:before:pointer-events-none aria-pressed:before:absolute aria-pressed:before:inset-0 aria-pressed:before:rounded-[inherit] aria-pressed:before:bg-[color-mix(in_srgb,var(--selected)_65%,transparent)]"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => formatting.onFormat(id)}
                  >
                    <Icon aria-hidden="true" className="relative" />
                  </ComposerButton>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
