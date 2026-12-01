import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { EmojiPicker } from "./EmojiPicker";
import { Sticker } from "../icons";

export function ExpressionPicker(props: ComponentProps<typeof EmojiPicker>) {
  const [open, setOpen] = useState<"emoji" | "gif" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={root} className="relative flex items-center gap-1">
      <button
        ref={trigger}
        type="button"
        aria-label="Emoji"
        title="Emoji"
        disabled={props.disabled}
        aria-expanded={open === "emoji"}
        aria-controls={id}
        aria-haspopup="dialog"
        onClick={() => setOpen(open === "emoji" ? null : "emoji")}
        className="grid size-9 place-items-center rounded-xl text-[var(--conversation-action,var(--ink-muted))] hover:bg-[var(--selected)] disabled:opacity-40"
      >
        <Sticker size={19} />
      </button>
      {props.onGifSend ? (
        <button
          type="button"
          aria-label="GIF"
          title="GIF"
          aria-haspopup="dialog"
          aria-expanded={open === "gif"}
          disabled={props.gifDisabled}
          onClick={() => setOpen(open === "gif" ? null : "gif")}
          className="grid size-9 place-items-center rounded-xl text-[var(--conversation-action,var(--ink-muted))] hover:bg-[var(--selected)] disabled:opacity-40"
        >
          <span className="rounded border-[1.5px] border-current px-0.5 py-1 text-[8px] font-extrabold leading-none">
            GIF
          </span>
        </button>
      ) : null}
      {open ? (
        <div
          id={id}
          role="dialog"
          aria-label="Chọn emoji hoặc GIF"
          className="absolute bottom-full left-0 z-20 mb-2"
        >
          <EmojiPicker
            {...props}
            key={open}
            initialTab={open}
            onSelect={(value) => {
              props.onSelect(value);
            }}
            onGifSend={
              props.onGifSend
                ? async (file, signal) => {
                    await props.onGifSend!(file, signal);
                    setOpen(null);
                  }
                : undefined
            }
          />
        </div>
      ) : null}
    </div>
  );
}
