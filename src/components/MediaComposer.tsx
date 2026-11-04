import { useEffect, useRef, useState } from "react";
import { Paperclip, Mic, X } from "../icons";
import { errorText } from "../api";
import { richApi, inspectMedia, mediaURL, type StagedFile } from "../rich-api";

export function MediaComposer({
  disabled,
  onSend,
  onError,
  onAlbum,
}: {
  disabled: boolean;
  onSend: (file: StagedFile) => Promise<void>;
  onError: (error: string) => void;
  onAlbum?: (files: StagedFile[], clientId: string) => Promise<void>;
}) {
  const [files, setFiles] = useState<StagedFile[]>([]),
    [busy, setBusy] = useState(false),
    [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null),
    albumRequest = useRef<{ key: string; id: string } | null>(null),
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
  async function pick() {
    setBusy(true);
    try {
      const picked = await richApi.pick();
      const result: StagedFile[] = [];
      for (const file of picked) {
        try {
          result.push(await inspectMedia(file));
        } catch {
          onError(
            `Không đọc được media “${file.name}”. Chọn tệp khác hoặc kiểm tra định dạng.`,
          );
        }
      }
      if (mounted.current)
        setFiles((current) => [...current, ...result].slice(0, 10));
    } catch (e) {
      onError(errorText(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function start() {
    try {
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
        setBusy(true);
        void richApi
          .stage(new Blob(chunks, { type: mime }))
          .then(inspectMedia)
          .then((file) => {
            if (mounted.current) setFiles((current) => [...current, file]);
          })
          .catch((e) => onError(errorText(e)))
          .finally(() => {
            if (mounted.current) setBusy(false);
          });
      };
      r.start(1000);
      setRecording(true);
      timer.current = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 120000);
    } catch {
      stream.current?.getTracks().forEach((t) => t.stop());
      onError("Không thể ghi âm. Kiểm tra quyền micro và thiết bị đầu vào.");
    }
  }
  async function send() {
    setBusy(true);
    try {
      for (const file of files) {
        await onSend(file);
        if (mounted.current)
          setFiles((current) => current.filter((f) => f.id !== file.id));
      }
    } catch (e) {
      onError(errorText(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function sendAlbum() {
    if (!onAlbum || files.length < 2 || files.some((f) => f.kind !== "image"))
      return;
    const key = files.map((f) => f.id).join(",");
    if (albumRequest.current?.key !== key)
      albumRequest.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    try {
      await onAlbum(files, albumRequest.current.id);
      if (mounted.current) setFiles([]);
      albumRequest.current = null;
    } catch (e) {
      onError(errorText(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <div className="mb-2 rounded-xl bg-[var(--selected)] p-2 text-[var(--ink)]">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || busy || recording}
          onClick={() => void pick()}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs hover:bg-[var(--brand-soft)] disabled:opacity-40"
        >
          <Paperclip size={16} />
          Thêm ảnh / tệp
        </button>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => (recording ? recorder.current?.stop() : void start())}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs hover:bg-[var(--brand-soft)] disabled:opacity-40"
        >
          <Mic size={16} />
          {recording ? "Dừng ghi âm" : "Ghi âm"}
        </button>
        {recording ? (
          <button
            className="min-h-9 rounded-lg px-3 text-xs"
            onClick={() => {
              cancelled.current = true;
              recorder.current?.stop();
              setRecording(false);
            }}
          >
            Hủy ghi âm
          </button>
        ) : null}
        <span role="status" className="text-xs text-[var(--ink-muted)]">
          {busy
            ? "Đang xử lý…"
            : recording
              ? "Đang ghi · tối đa 2 phút"
              : "Tối đa 20 MB/tệp · chọn tối đa 10 tệp"}
        </span>
      </div>
      {files.length ? (
        <>
          <ul className="mt-2 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
            {files.map((file) => (
              <li
                key={file.id}
                className="flex max-w-full items-center gap-2 rounded-lg bg-[var(--surface)] p-2"
              >
                {file.kind === "image" ? (
                  <img
                    src={mediaURL(file.id)}
                    alt=""
                    className="size-10 rounded object-cover"
                  />
                ) : null}
                <span className="truncate text-xs">{file.name}</span>
                {file.kind === "audio" ? (
                  <audio
                    src={mediaURL(file.id)}
                    controls
                    preload="metadata"
                    aria-label={`Nghe trước ${file.name}`}
                    className="h-10 w-48 max-w-full"
                  />
                ) : null}
                <button
                  disabled={busy}
                  aria-label={`Bỏ ${file.name}`}
                  onClick={() =>
                    setFiles((current) =>
                      current.filter((f) => f.id !== file.id),
                    )
                  }
                  className="p-2"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            {onAlbum
              ? "Có thể gộp 2–10 ảnh thành album hoặc gửi từng tệp riêng."
              : "Các tệp được gửi thành từng tin riêng. Hội thoại này chưa hỗ trợ gửi album qua connector."}
          </p>
          <button
            disabled={busy || disabled}
            onClick={() => void send()}
            className="mt-2 min-h-9 rounded-lg bg-[var(--brand)] px-4 text-sm text-[var(--on-brand)] disabled:opacity-40"
          >
            Gửi {files.length} tệp
          </button>
          {onAlbum &&
          files.length >= 2 &&
          files.every((f) => f.kind === "image") ? (
            <button
              disabled={busy || disabled}
              onClick={() => void sendAlbum()}
              className="ml-2 mt-2 min-h-9 rounded-lg bg-[var(--brand)] px-4 text-sm text-[var(--on-brand)] disabled:opacity-40"
            >
              Gửi album {files.length} ảnh
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
