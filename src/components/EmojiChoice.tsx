import { useEffect, useRef } from "react";
import type { AppleEmoji } from "../emoji";
import { Emoji } from "./Emoji";

export function EmojiChoice({
  emoji,
  disabled,
  reaction,
  hasVariants,
  expanded,
  onChoose,
  onVariants,
}: {
  emoji: AppleEmoji;
  disabled: boolean;
  reaction: boolean;
  hasVariants: boolean;
  expanded: boolean;
  onChoose: () => void;
  onVariants: (button: HTMLButtonElement) => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  function cancel() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }
  useEffect(() => cancel, []);
  return (
    <button
      type="button"
      role={reaction ? "menuitem" : undefined}
      disabled={disabled}
      data-emoji-base={emoji.baseValue}
      aria-label={`${reaction ? "Thả" : "Chèn"} ${emoji.value}`}
      aria-haspopup={hasVariants ? "dialog" : undefined}
      aria-expanded={hasVariants ? expanded : undefined}
      title={`${emoji.name}${hasVariants ? " · Nhấn giữ để đổi màu da" : ""}`}
      onPointerDown={(event) => {
        if (disabled || !hasVariants || event.button > 0) return;
        cancel();
        held.current = false;
        start.current = { x: event.clientX, y: event.clientY };
        const button = event.currentTarget;
        timer.current = setTimeout(() => {
          held.current = true;
          onVariants(button);
        }, 450);
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onPointerMove={(event) => {
        if (
          Math.hypot(
            event.clientX - start.current.x,
            event.clientY - start.current.y,
          ) > 8
        )
          cancel();
      }}
      onClick={() => {
        cancel();
        if (held.current) {
          held.current = false;
          return;
        }
        onChoose();
      }}
      onContextMenu={(event) => {
        if (!hasVariants) return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
        held.current = true;
        onVariants(event.currentTarget);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") held.current = false;
        if (
          hasVariants &&
          (event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10") ||
            (event.altKey && event.key === "ArrowDown"))
        ) {
          event.preventDefault();
          event.stopPropagation();
          onVariants(event.currentTarget);
        }
      }}
      className="relative grid h-9 min-w-0 touch-pan-y select-none place-items-center rounded-lg text-[24px] hover:bg-[var(--brand-soft)] disabled:opacity-40"
    >
      <Emoji value={emoji.value} />
      {hasVariants ? (
        <span
          aria-hidden="true"
          className="absolute bottom-0.5 right-0.5 size-0 border-b-[4px] border-l-[4px] border-b-[var(--ink-subtle)] border-l-transparent"
        />
      ) : null}
    </button>
  );
}
