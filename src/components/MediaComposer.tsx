import { useEffect, useRef, useState, type ReactNode } from "react";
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

export function MediaComposer({
  disabled,
  files,
  onFilesChange,
  onBusyChange,
  onError,
  children,
}: {
  disabled: boolean;
  files: StagedFile[];
  onFilesChange: (update: (current: StagedFile[]) => StagedFile[]) => void;
  onBusyChange: (busy: boolean) => void;
  onError: (error: string) => void;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false),
    [recording, setRecording] = useState(false);
  const setFiles = onFilesChange;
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
  const toolBase =
    "grid size-9 shrink-0 place-items-center rounded-xl hover:bg-[var(--selected)] disabled:opacity-40";
  const tool = `${toolBase} text-[var(--conversation-action,var(--ink-muted))]`;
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
                <button
                  type="button"
                  disabled={disabled || busy}
                  aria-label={`Bỏ ${file.name}`}
                  onClick={() =>
                    setFiles((current) =>
                      current.filter((f) => f.id !== file.id),
                    )
                  }
                  className="grid size-7 shrink-0 place-items-center rounded-lg hover:bg-[var(--selected)]"
                >
                  <X size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="flex items-center gap-1 pb-1 text-[var(--ink)]">
        {children}
        <button
          type="button"
          aria-label="Thêm ảnh"
          title="Thêm ảnh"
          disabled={disabled || busy || recording || files.length >= 10}
          onClick={() => void pick(true)}
          className={tool}
        >
          <ImageIcon size={19} />
        </button>
        <button
          type="button"
          aria-label="Thêm tệp"
          title="Thêm tệp"
          disabled={disabled || busy || recording || files.length >= 10}
          onClick={() => void pick()}
          className={tool}
        >
          <Paperclip size={19} />
        </button>
        <button
          type="button"
          aria-label={recording ? "Dừng ghi âm" : "Ghi âm"}
          title={recording ? "Dừng ghi âm" : "Ghi âm"}
          disabled={
            disabled ||
            (busy && !recording) ||
            (!recording && files.length >= 10)
          }
          onClick={() => (recording ? recorder.current?.stop() : void start())}
          className={recording ? `${toolBase} text-[var(--danger)]` : tool}
        >
          {recording ? <Square size={18} /> : <Mic size={19} />}
        </button>
        {recording ? (
          <button
            type="button"
            aria-label="Hủy ghi âm"
            title="Hủy ghi âm"
            className={tool}
            onClick={() => {
              cancelled.current = true;
              recorder.current?.stop();
              setRecording(false);
              processing(false);
            }}
          >
            <X size={17} />
          </button>
        ) : null}
        {busy || recording ? (
          <span role="status" className="text-[11px] text-[var(--ink-muted)]">
            {recording ? "Đang ghi âm…" : "Đang xử lý…"}
          </span>
        ) : null}
      </div>
    </>
  );
}
