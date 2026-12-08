import { useId } from "react";
import type { useConversationWallpaper } from "../conversation-wallpaper";
import { Image } from "../icons";
import { GlassButton } from "./liquid-glass/glass-button";

export function ConversationWallpaperSettings({
  image,
  available,
  busy,
  error,
  change,
  group = false,
}: ReturnType<typeof useConversationWallpaper> & { group?: boolean }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={group ? undefined : titleId}
      aria-busy={busy}
      className={`flex flex-wrap items-center rounded-2xl border border-[var(--divider)] bg-[var(--surface-raised)] ${group ? "gap-3 p-3" : "gap-x-6 gap-y-4 p-5"}`}
    >
      <div className={`min-w-0 ${group ? "w-full" : "flex-1 basis-64"}`}>
        {!group && (
          <>
            <h2 id={titleId} className="text-lg font-bold">
              Ảnh nền chung
            </h2>
            <p className="mt-1 text-sm leading-6 text-[var(--ink-muted)]">
              Dùng cho các hội thoại chưa có nền riêng và không dùng nền nhóm.
            </p>
          </>
        )}
        <div
          className={`flex flex-wrap items-center gap-2 ${group ? "" : "mt-3"}`}
        >
          <GlassButton
            onClick={() => void change("pick")}
            disabled={!available || busy}
            material="tinted"
            shadow={false}
            className="min-h-11 bg-[var(--brand-soft)] text-[var(--brand)]"
          >
            {image ? "Đổi ảnh nền" : "Chọn ảnh nền"}
          </GlassButton>
          {image ? (
            <button
              type="button"
              onClick={() => void change("clear")}
              disabled={busy}
              className="min-h-11 rounded-full px-3 text-sm font-semibold text-[var(--ink-muted)] hover:bg-[var(--selected)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] disabled:opacity-50"
            >
              Gỡ ảnh nền
            </button>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
      </div>
      <div
        className={`relative grid max-w-full shrink-0 place-items-center overflow-hidden rounded-xl border border-[var(--divider)] bg-[var(--surface)] ${group ? "order-first aspect-[8/3] w-full" : "aspect-video w-44"}`}
      >
        {image ? (
          <img
            src={image}
            alt={
              group ? "Xem trước ảnh nền nhóm" : "Xem trước ảnh nền hội thoại"
            }
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <Image
            aria-hidden="true"
            size={25}
            className="text-[var(--ink-muted)]"
          />
        )}
      </div>
    </section>
  );
}
