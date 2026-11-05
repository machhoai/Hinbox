import { useEffect, useRef, useState } from "react";
import {
  readGiphyKey,
  saveGiphyKey,
  searchGifs,
  stageGif,
  trackGif,
  type Gif,
} from "../gif-api";
import type { StagedFile } from "../rich-api";
import { Search, Settings, X } from "../icons";
import poweredByLight from "../assets/giphy/powered-by-light.png";
import poweredByDark from "../assets/giphy/powered-by-dark.png";

function GifTile({
  gif,
  disabled,
  onSelect,
}: {
  gif: Gif;
  disabled: boolean;
  onSelect: () => void;
}) {
  const root = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        trackGif(gif, "onload");
        observer.disconnect();
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [gif]);
  return (
    <button
      ref={root}
      type="button"
      aria-label={`Chọn ${gif.title}`}
      disabled={disabled}
      onClick={onSelect}
      className="relative overflow-hidden rounded-lg bg-[var(--selected)] text-left focus-visible:ring-2 focus-visible:ring-[var(--brand)] disabled:opacity-50"
    >
      <img
        src={gif.previewUrl}
        alt={gif.title}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-28 w-full object-cover"
      />
      {gif.creator ? (
        <span className="absolute bottom-0 left-0 right-0 truncate bg-black/65 px-2 py-1 text-[10px] text-white">
          {gif.creator}
        </span>
      ) : null}
    </button>
  );
}
export function GifPicker({
  onSend,
  disabled = false,
  addToComposer = false,
}: {
  onSend: (file: StagedFile, signal: AbortSignal) => Promise<void>;
  disabled?: boolean;
  addToComposer?: boolean;
}) {
  const [key, setKey] = useState(readGiphyKey),
    [keyDraft, setKeyDraft] = useState(key),
    [settings, setSettings] = useState(!key);
  const [query, setQuery] = useState(""),
    [gifs, setGifs] = useState<Gif[]>([]),
    [offset, setOffset] = useState(0),
    [hasMore, setHasMore] = useState(false),
    [busy, setBusy] = useState(!!key),
    [sending, setSending] = useState(false),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<Gif | null>(null),
    [retry, setRetry] = useState(0);
  const request = useRef<AbortController | null>(null),
    sendingRequest = useRef<AbortController | null>(null),
    sendLock = useRef(false),
    staged = useRef<{ id: string; file: StagedFile } | null>(null),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
      sendingRequest.current?.abort();
    };
  }, []);
  useEffect(() => {
    request.current?.abort();
    if (!key || settings) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => {
      void searchGifs(key, query, 0, controller.signal)
        .then((page) => {
          if (controller.signal.aborted) return;
          setGifs(page.gifs);
          setOffset(page.nextOffset);
          setHasMore(page.hasMore);
        })
        .catch((e) => {
          if (!controller.signal.aborted)
            setError(e instanceof Error ? e.message : "Không tải được GIF.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, query, settings, retry]);
  function resetSearch() {
    request.current?.abort();
    setGifs([]);
    setOffset(0);
    setHasMore(false);
    setSelected(null);
    setError("");
    setBusy(true);
  }
  async function more() {
    if (busy || !hasMore) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const page = await searchGifs(key, query, offset, controller.signal);
      if (controller.signal.aborted) return;
      setGifs((current) => [
        ...current,
        ...page.gifs.filter(
          (gif) => !current.some((item) => item.id === gif.id),
        ),
      ]);
      setOffset(page.nextOffset);
      setHasMore(page.hasMore);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Không tải được GIF.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  async function send() {
    if (!selected || disabled || sendLock.current) return;
    sendLock.current = true;
    setSending(true);
    setError("");
    const gif = selected,
      controller = new AbortController();
    sendingRequest.current = controller;
    try {
      const file =
        staged.current?.id === gif.id
          ? staged.current.file
          : await stageGif(gif, controller.signal);
      staged.current = { id: gif.id, file };
      controller.signal.throwIfAborted();
      await onSend(file, controller.signal);
      if (!addToComposer) trackGif(gif, "onsent");
      if (mounted.current) {
        setSelected(null);
        staged.current = null;
      }
    } catch (e) {
      if (mounted.current && !controller.signal.aborted)
        setError(
          e instanceof Error
            ? e.message
            : "Không gửi được GIF. Vui lòng thử lại.",
        );
    } finally {
      sendLock.current = false;
      if (mounted.current) setSending(false);
    }
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-3 pt-3">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--control-border)] bg-[var(--canvas)] px-3 text-[var(--ink-muted)]">
          <Search size={18} />
          <input
            aria-label="Tìm GIF"
            placeholder="Tìm GIF trên GIPHY"
            value={query}
            disabled={sending}
            onChange={(e) => {
              resetSearch();
              setQuery(e.target.value);
            }}
            className="h-10 min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none"
          />
        </label>
        <button
          type="button"
          aria-label="Kết nối GIPHY"
          aria-expanded={settings}
          disabled={sending}
          onClick={() => {
            resetSearch();
            setKeyDraft(key);
            setSettings(key ? !settings : true);
          }}
          className="grid size-10 place-items-center rounded-xl text-[var(--ink-muted)] hover:bg-[var(--brand-soft)]"
        >
          <Settings size={19} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {settings ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              try {
                saveGiphyKey(keyDraft);
                resetSearch();
                setKey(keyDraft.trim());
                setSettings(false);
                setError("");
              } catch {
                setError("Không lưu được API key trên thiết bị này.");
              }
            }}
            className="space-y-3 rounded-xl bg-[var(--selected)] p-3 text-sm"
          >
            <p className="font-semibold">Kết nối GIPHY</p>
            <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
              Nhập API key của bạn để tìm và gửi GIF. Key được lưu trên thiết bị
              này.
            </p>
            <input
              type="password"
              aria-label="API key GIPHY"
              autoComplete="off"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              className="h-10 w-full rounded-lg bg-[var(--surface)] px-3 text-sm"
              placeholder="GIPHY API key"
            />
            <div className="flex items-center justify-between gap-2">
              <a
                href="https://developers.giphy.com/dashboard/"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[var(--brand)] underline"
              >
                Lấy API key
              </a>
              <button
                type="submit"
                disabled={!keyDraft.trim()}
                className="min-h-9 rounded-lg bg-[var(--brand)] px-3 text-xs text-[var(--on-brand)] disabled:opacity-40"
              >
                Lưu kết nối
              </button>
            </div>
            {key ? (
              <button
                type="button"
                onClick={() => {
                  saveGiphyKey("");
                  resetSearch();
                  setKey("");
                  setKeyDraft("");
                }}
                className="min-h-9 text-xs text-[var(--ink-muted)] underline"
              >
                Xóa key đã lưu
              </button>
            ) : null}
          </form>
        ) : (
          <>
            <p className="mb-2 text-xs font-medium text-[var(--ink-muted)]">
              {query.trim() ? "Kết quả tìm kiếm" : "GIF thịnh hành"}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {gifs.map((gif) => (
                <GifTile
                  key={gif.id}
                  gif={gif}
                  disabled={sending || disabled}
                  onSelect={() => {
                    trackGif(gif, "onclick");
                    setSelected(gif);
                    setError("");
                  }}
                />
              ))}
            </div>
            {busy ? (
              <p
                role="status"
                className="py-4 text-center text-xs text-[var(--ink-muted)]"
              >
                Đang tải GIF…
              </p>
            ) : null}
            {!busy && !gifs.length && !error ? (
              <p
                role="status"
                className="py-4 text-center text-xs text-[var(--ink-muted)]"
              >
                Không tìm thấy GIF.
              </p>
            ) : null}
            {hasMore ? (
              <button
                type="button"
                disabled={busy || sending}
                onClick={() => void more()}
                className="mt-3 min-h-9 w-full rounded-lg bg-[var(--selected)] text-xs disabled:opacity-40"
              >
                Tải thêm GIF
              </button>
            ) : null}
          </>
        )}
        {error ? (
          <div
            role="alert"
            className="mt-3 rounded-lg bg-[var(--selected)] p-3 text-xs"
          >
            <p>{error}</p>
            {!selected && !settings ? (
              <button
                type="button"
                onClick={() => {
                  resetSearch();
                  setRetry(retry + 1);
                }}
                className="mt-2 min-h-8 underline"
              >
                Thử lại
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {selected && !settings ? (
        <div className="flex items-center gap-3 border-t border-[var(--control-border)] px-3 py-2">
          <img
            src={selected.previewUrl}
            alt={selected.title}
            className="size-12 rounded-lg object-cover"
          />
          <span className="min-w-0 flex-1 truncate text-xs">
            {selected.title}
          </span>
          <button
            type="button"
            disabled={disabled || sending}
            onClick={() => void send()}
            className="min-h-9 shrink-0 rounded-lg bg-[var(--brand)] px-3 text-xs text-[var(--on-brand)] disabled:opacity-40"
          >
            {sending
              ? addToComposer
                ? "Đang xử lý…"
                : "Đang gửi…"
              : addToComposer
                ? "Thêm GIF"
                : "Gửi GIF"}
          </button>
          <button
            type="button"
            aria-label="Bỏ chọn GIF"
            disabled={sending}
            onClick={() => setSelected(null)}
            className="grid size-8 place-items-center"
          >
            <X size={16} />
          </button>
        </div>
      ) : null}
      <a
        href="https://giphy.com/"
        target="_blank"
        rel="noreferrer"
        className="mx-auto block pb-2"
      >
        <img
          src={poweredByLight}
          alt="Powered by GIPHY"
          className="h-auto w-32 dark:hidden"
        />
        <img
          src={poweredByDark}
          alt="Powered by GIPHY"
          className="hidden h-auto w-32 dark:block"
        />
      </a>
    </div>
  );
}
