import { useLayoutEffect, useRef } from "react";

export function ComposerInput({
  value,
  disabled,
  onChange,
  onSend,
}: {
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
  onSend: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = input.current;
    if (!node) return;
    const resize = () => {
      node.style.height = "auto";
      node.style.height = `${Math.max(48, Math.min(node.scrollHeight, 240))}px`;
      node.style.overflowY = node.scrollHeight > 240 ? "auto" : "hidden";
    };
    resize();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (node.clientWidth !== width) {
              width = node.clientWidth;
              resize();
            }
          });
    let width = node.clientWidth;
    observer?.observe(node);
    return () => observer?.disconnect();
  }, [value]);
  return (
    <textarea
      ref={input}
      id="draft"
      aria-label="Bản nháp riêng cho hội thoại"
      rows={1}
      placeholder="Nhập tin nhắn…"
      value={value}
      disabled={disabled}
      maxLength={8000}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (
          event.key !== "Enter" ||
          event.nativeEvent.isComposing ||
          event.nativeEvent.keyCode === 229
        )
          return;
        if (event.ctrlKey) {
          event.preventDefault();
          const node = event.currentTarget;
          const start = node.selectionStart,
            end = node.selectionEnd;
          const next = `${value.slice(0, start)}\n${value.slice(end)}`;
          if (next.length > 8000) return;
          onChange(next);
          requestAnimationFrame(() => {
            if (node.isConnected) node.setSelectionRange(start + 1, start + 1);
          });
          return;
        }
        event.preventDefault();
        onSend();
      }}
      className="block max-h-60 min-h-12 w-full resize-none bg-transparent py-3 text-[14px] leading-6 text-[var(--ink)] outline-none placeholder:text-[var(--ink-subtle)]"
    />
  );
}
