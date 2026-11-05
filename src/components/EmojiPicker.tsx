import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  baseEmojis,
  emojiVariants,
  findEmoji,
  type AppleEmoji,
} from "../emoji";
import type { StagedFile } from "../rich-api";
import {
  Clock,
  Sticker,
  Paw,
  Cafe,
  Car,
  Football,
  Bulb,
  Grid,
  Flag,
  Search,
} from "../icons";
import { Emoji } from "./Emoji";
import { GifPicker } from "./GifPicker";
import { EmojiChoice } from "./EmojiChoice";

const choiceKey = "unified-inbox.emoji-variants";
function readChoices(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(choiceKey) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([base, selected]) =>
          typeof selected === "string" &&
          findEmoji(selected)?.baseValue === base,
      ),
    );
  } catch {
    return {};
  }
}

const groups = [
  { id: "recent", label: "Gần đây", Icon: Clock },
  { id: "people", label: "Mặt cười & con người", Icon: Sticker },
  { id: "nature", label: "Động vật & thiên nhiên", Icon: Paw },
  { id: "food", label: "Đồ ăn & thức uống", Icon: Cafe },
  { id: "travel", label: "Du lịch & địa điểm", Icon: Car },
  { id: "activities", label: "Hoạt động", Icon: Football },
  { id: "objects", label: "Đồ vật", Icon: Bulb },
  { id: "symbols", label: "Ký hiệu", Icon: Grid },
  { id: "flags", label: "Cờ", Icon: Flag },
];
const categoryGroup: Record<string, string> = {
  "Smileys & Emotion": "people",
  "People & Body": "people",
  Component: "people",
  "Animals & Nature": "nature",
  "Food & Drink": "food",
  "Travel & Places": "travel",
  Activities: "activities",
  Objects: "objects",
  Symbols: "symbols",
  Flags: "flags",
};
const recentKey = "unified-inbox.recent-emoji";
function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
    return Array.isArray(value)
      ? value
          .filter(
            (item): item is string =>
              typeof item === "string" && !!findEmoji(item),
          )
          .slice(0, 36)
      : [];
  } catch {
    return [];
  }
}
type Row = {
  top: number;
  height: number;
  group: string;
  title?: string;
  emojis?: AppleEmoji[];
};

function makeLayout(
  query: string,
  recent: string[],
  choices: Record<string, string>,
) {
  const rows: Row[] = [];
  let top = 0;
  let count = 0;
  const search = query.trim().toLowerCase();
  for (const group of groups) {
    if (search && group.id === "recent") continue;
    const list =
      group.id === "recent"
        ? recent
            .map(findEmoji)
            .filter((value): value is AppleEmoji => !!value)
            .filter(
              (emoji, index, all) =>
                all.findIndex((item) => item.baseValue === emoji.baseValue) ===
                index,
            )
        : baseEmojis.filter(
            (emoji) => categoryGroup[emoji.category] === group.id,
          );
    const matches = list
      .filter(
        (emoji) =>
          !search ||
          emojiVariants(emoji.value).some((variant) =>
            `${variant.search} ${group.label}`.toLowerCase().includes(search),
          ),
      )
      .map((emoji) => findEmoji(choices[emoji.baseValue] ?? "") ?? emoji);
    if (!matches.length) continue;
    rows.push({
      top,
      height: 38,
      group: group.id,
      title: group.label,
    });
    top += 38;
    for (let index = 0; index < matches.length; index += 9) {
      rows.push({
        top,
        height: 38,
        group: group.id,
        emojis: matches.slice(index, index + 9),
      });
      top += 38;
    }
    count += matches.length;
  }
  return { rows, height: top, count };
}

export function EmojiPicker({
  onSelect,
  disabled = false,
  reaction = false,
  onGifSend,
  gifDisabled = false,
  initialTab = "emoji",
  gifAddToComposer = false,
}: {
  onSelect: (emoji: string) => void;
  disabled?: boolean;
  reaction?: boolean;
  onGifSend?: (file: StagedFile, signal: AbortSignal) => Promise<void>;
  gifDisabled?: boolean;
  initialTab?: "emoji" | "gif";
  gifAddToComposer?: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState(""),
    [tab, setTab] = useState<"emoji" | "gif">(initialTab),
    [recent, setRecent] = useState(readRecent),
    [scrollY, setScrollY] = useState(0),
    [active, setActive] = useState("people"),
    [choices, setChoices] = useState(readChoices),
    [variants, setVariants] = useState<{
      emoji: AppleEmoji;
      left: number;
      top: number;
      width: number;
      trigger: HTMLButtonElement;
    } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const variantPanel = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const layout = useMemo(
    () => makeLayout(query, recent, choices),
    [query, recent, choices],
  );
  const fullLayout = useMemo(
    () => makeLayout("", recent, choices),
    [recent, choices],
  );
  const pendingScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (pendingScroll.current !== null && scroll.current) {
      scroll.current.scrollTop = pendingScroll.current;
      pendingScroll.current = null;
    }
  }, [layout, scrollY]);
  useLayoutEffect(() => {
    if (variants)
      variantPanel.current
        ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        ?.focus();
    else if (pendingFocus.current) {
      root.current
        ?.querySelector<HTMLButtonElement>(
          `[data-emoji-base="${pendingFocus.current}"]`,
        )
        ?.focus();
      pendingFocus.current = null;
    }
  }, [variants, choices, recent]);
  function openVariants(emoji: AppleEmoji, trigger: HTMLButtonElement) {
    const bounds = root.current?.getBoundingClientRect();
    if (!bounds) return;
    const anchor = trigger.getBoundingClientRect();
    const width = Math.min(320, bounds.width - 24);
    const height = Math.min(
      256,
      Math.ceil(emojiVariants(emoji.value).length / 6) * 40 + 44,
    );
    setVariants({
      emoji,
      trigger,
      width,
      left: Math.max(
        12,
        Math.min(
          anchor.left - bounds.left - width / 2 + 18,
          bounds.width - width - 12,
        ),
      ),
      top: Math.max(
        12,
        Math.min(
          anchor.top - bounds.top - height - 6,
          bounds.height - height - 12,
        ),
      ),
    });
  }
  function choose(value: string) {
    const selected = findEmoji(value);
    const next = [
      value,
      ...recent.filter(
        (item) => findEmoji(item)?.baseValue !== selected?.baseValue,
      ),
    ].slice(0, 36);
    if (selected && emojiVariants(value).length > 1) {
      const updated = { ...choices, [selected.baseValue]: value };
      setChoices(updated);
      try {
        localStorage.setItem(choiceKey, JSON.stringify(updated));
      } catch {
        /* Keep the selection for this session. */
      }
    }
    setRecent(next);
    try {
      localStorage.setItem(recentKey, JSON.stringify(next));
    } catch {
      /* Selection still works without storage. */
    }
    onSelect(value);
  }
  function changeTab(next: "emoji" | "gif") {
    setTab(next);
    if (next === "emoji") {
      setScrollY(0);
      setActive("people");
    }
  }
  return (
    <div
      ref={root}
      role="group"
      aria-label="Bộ emoji Apple"
      className="relative flex h-[500px] max-h-[min(500px,calc(100dvh-160px))] w-[380px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-[20px] bg-[var(--surface)] text-[var(--ink)] shadow-xl"
    >
      {tab === "emoji" ? (
        <>
          <nav
            aria-label="Nhóm emoji"
            className="flex shrink-0 items-center justify-between px-2 py-2"
          >
            {groups.map(({ id: group, label, Icon }) => (
              <button
                key={group}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={active === group}
                disabled={group === "recent" && !recent.length}
                onClick={() => {
                  setQuery("");
                  const offset =
                    fullLayout.rows.find((row) => row.group === group)?.top ??
                    0;
                  pendingScroll.current = offset;
                  setScrollY(offset);
                  setActive(group);
                }}
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors ${active === group ? "bg-[var(--brand-soft)] text-[var(--brand)]" : "text-[var(--ink-muted)] hover:bg-[var(--selected)]"}`}
              >
                <Icon size={21} />
              </button>
            ))}
          </nav>
          <div className="px-3 pb-1 pt-1">
            <label className="flex items-center gap-2 rounded-xl h-8 border-[var(--control-border)] text-[var(--ink-muted)]">
              <Search size={16} />
              <input
                aria-label="Tìm emoji"
                placeholder="Tìm emoji"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  if (scroll.current) scroll.current.scrollTop = 0;
                  setScrollY(0);
                }}
                className="h-10 min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none"
              />
            </label>
          </div>
          <div
            id={`${id}-emoji`}
            role="tabpanel"
            aria-labelledby={`${id}-emoji-tab`}
            ref={scroll}
            onScroll={(event) => {
              const top = event.currentTarget.scrollTop;
              setScrollY(top);
              const heading = layout.rows
                .filter((row) => row.title && row.top <= top + 40)
                .at(-1);
              if (heading) setActive(heading.group);
            }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-2"
            data-testid="emoji-scroll"
          >
            {layout.count ? (
              <div className="relative" style={{ height: layout.height }}>
                {layout.rows
                  .filter(
                    (row) =>
                      row.top + row.height >= scrollY - 76 &&
                      row.top <= scrollY + 480,
                  )
                  .map((row) => (
                    <div
                      key={`${row.group}-${row.top}`}
                      className="absolute left-0 right-0"
                      style={{ top: row.top, height: row.height }}
                    >
                      {row.title ? (
                        <h3 className="flex h-full items-center text-[12px] font-semibold text-[var(--ink-muted)]">
                          {row.title}
                        </h3>
                      ) : (
                        <div className="grid h-full grid-cols-9 items-center gap-0.5">
                          {row.emojis!.map((emoji) => (
                            <EmojiChoice
                              key={emoji.baseValue}
                              emoji={emoji}
                              disabled={disabled}
                              reaction={reaction}
                              hasVariants={
                                emojiVariants(emoji.value).length > 1
                              }
                              expanded={
                                variants?.emoji.baseValue === emoji.baseValue
                              }
                              onChoose={() => choose(emoji.value)}
                              onVariants={(button) =>
                                openVariants(emoji, button)
                              }
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            ) : (
              <p
                role="status"
                className="py-8 text-center text-xs text-[var(--ink-muted)]"
              >
                Không tìm thấy emoji.
              </p>
            )}
          </div>
        </>
      ) : onGifSend ? (
        <div
          id={`${id}-gif`}
          role="tabpanel"
          aria-labelledby={`${id}-gif-tab`}
          className="flex min-h-0 flex-1 flex-col"
        >
          <GifPicker
            disabled={gifDisabled}
            onSend={onGifSend}
            addToComposer={gifAddToComposer}
          />
        </div>
      ) : null}
      <div
        role="tablist"
        aria-label="Emoji và GIF"
        onKeyDown={(event) => {
          if (
            !onGifSend ||
            reaction ||
            !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
          )
            return;
          event.preventDefault();
          const next =
            event.key === "Home"
              ? "emoji"
              : event.key === "End"
                ? "gif"
                : tab === "emoji"
                  ? "gif"
                  : "emoji";
          changeTab(next);
          document.getElementById(`${id}-${next}-tab`)?.focus();
        }}
        className="flex shrink-0 items-center justify-center gap-3 p-1"
      >
        <button
          type="button"
          role="tab"
          id={`${id}-emoji-tab`}
          aria-controls={`${id}-emoji`}
          aria-selected={tab === "emoji"}
          tabIndex={tab === "emoji" ? 0 : -1}
          onClick={() => changeTab("emoji")}
          className={`grid size-8 place-items-center rounded-xl ${tab === "emoji" ? "bg-[var(--brand-soft)] text-[var(--brand)]" : "text-[var(--ink-muted)] hover:bg-[var(--selected)]"}`}
          aria-label="Emoji"
        >
          <Sticker size={24} />
        </button>
        {!reaction && onGifSend ? (
          <button
            type="button"
            role="tab"
            id={`${id}-gif-tab`}
            aria-controls={`${id}-gif`}
            aria-selected={tab === "gif"}
            tabIndex={tab === "gif" ? 0 : -1}
            onClick={() => changeTab("gif")}
            className={`grid size-8 place-items-center rounded-xl ${tab === "gif" ? "bg-[var(--brand-soft)] text-[var(--brand)]" : "text-[var(--ink-muted)] hover:bg-[var(--selected)]"}`}
            aria-label="GIF"
          >
            <span className="rounded-md border-2 border-current px-0.5 py-1 text-[10px] font-extrabold leading-none">
              GIF
            </span>
          </button>
        ) : null}
      </div>
      {variants ? (
        <div
          className="absolute inset-0 z-30"
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape") {
              event.preventDefault();
              setVariants(null);
              variants.trigger.focus();
              return;
            }
            if (
              ![
                "Tab",
                "ArrowLeft",
                "ArrowRight",
                "ArrowUp",
                "ArrowDown",
                "Home",
                "End",
              ].includes(event.key)
            )
              return;
            event.preventDefault();
            const buttons = Array.from(
              variantPanel.current?.querySelectorAll<HTMLButtonElement>(
                "button",
              ) ?? [],
            );
            const index = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            const step =
              event.key === "ArrowUp"
                ? -6
                : event.key === "ArrowDown"
                  ? 6
                  : event.key === "ArrowLeft" ||
                      (event.key === "Tab" && event.shiftKey)
                    ? -1
                    : 1;
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? buttons.length - 1
                  : (index + step + buttons.length) % buttons.length;
            buttons[next]?.focus();
          }}
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label="Đóng lựa chọn màu da"
            className="absolute inset-0 cursor-default"
            onClick={() => {
              setVariants(null);
              variants.trigger.focus();
            }}
          />
          <div
            ref={variantPanel}
            role="dialog"
            aria-label="Chọn phiên bản màu da"
            aria-modal="true"
            className="absolute max-h-64 overflow-y-auto rounded-2xl border border-[var(--control-border)] bg-[var(--surface)] p-2 shadow-xl"
            style={{
              left: variants.left,
              top: variants.top,
              width: variants.width,
            }}
          >
            <p className="px-1 pb-2 pt-1 text-xs font-semibold text-[var(--ink-muted)]">
              Chọn màu da
            </p>
            <div className="grid grid-cols-6 gap-1">
              {emojiVariants(variants.emoji.value).map((emoji) => (
                <button
                  key={emoji.value}
                  type="button"
                  disabled={disabled}
                  aria-label={`Chọn ${emoji.value}`}
                  aria-pressed={emoji.value === variants.emoji.value}
                  onClick={() => {
                    setVariants(null);
                    pendingFocus.current = emoji.baseValue;
                    choose(emoji.value);
                  }}
                  className="grid h-9 place-items-center rounded-lg text-2xl hover:bg-[var(--brand-soft)] aria-pressed:bg-[var(--brand-soft)]"
                >
                  <Emoji value={emoji.value} />
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
