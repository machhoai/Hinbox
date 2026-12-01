import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Mention } from "../contracts";
import { api } from "../api";

export function ComposerInput({
    value,
    disabled,
    onChange,
    onSend,
    mentionGroup,
    mentionEveryone = true,
    mentions,
    onMention,
}: {
    value: string;
    disabled: boolean;
    onChange: (text: string, caret?: number) => void;
    onSend: () => void;
    mentionGroup?: string;
    mentionEveryone?: boolean;
    mentions?: Mention[];
    onMention?: (
        text: string,
        start: number,
        end: number,
        mention: Mention,
    ) => void;
}) {
    const input = useRef<HTMLTextAreaElement>(null);
    const pickerId = useId();
    const [token, setToken] = useState<{
        start: number;
        end: number;
        query: string;
    } | null>(null);
    const [members, setMembers] = useState<
        Awaited<ReturnType<typeof api.conversationMembers>>
    >([]);
    const [active, setActive] = useState(0);
    const pickerOpen = Boolean(mentionGroup && token);
    useEffect(() => {
        if (!mentionGroup || !pickerOpen) return;
        let current = true;
        void api
            .conversationMembers(mentionGroup)
            .then((rows) => {
                if (current) setMembers(rows);
            })
            .catch(() => {
                if (current) setMembers([]);
            });
        return () => {
            current = false;
        };
    }, [mentionGroup, pickerOpen]);
    const term = token?.query.toLocaleLowerCase("vi") ?? "";
    const options = pickerOpen
        ? [
            ...(members.length && mentionEveryone
                ? [
                    {
                        sourceId: "-1",
                        name: "Mọi người",
                        profileName: "all",
                    },
                ]
                : []),
            ...members.filter(
                (member) =>
                    !member.isSelf &&
                    (!!member.profileName || member.name !== "Thành viên"),
            ),
        ]
            .filter((member) =>
                [member.name, member.profileName].some((name) =>
                    name.toLocaleLowerCase("vi").includes(term),
                ),
            )
            .slice(0, 12)
        : [];

    function updateToken(text: string, caret: number) {
        const match = mentionGroup
            ? /(?:^|\s)@([^@\r\n]{0,60})$/u.exec(text.slice(0, caret))
            : null;
        const start = match ? caret - match[1].length - 1 : caret;
        const inMention = mentions?.some(
            (mention) => start >= mention.pos && start < mention.pos + mention.len,
        );
        setToken(
            match && !inMention ? { start, end: caret, query: match[1] } : null,
        );
        setActive(0);
    }
    function select(index: number) {
        const row = options[index];
        const node = input.current;
        if (!row || !token || !node || !onMention) return;
        const label = `@${row.name}`;
        const text =
            value.slice(0, token.start) + label + " " + value.slice(token.end);
        if (text.length > 8000 || (mentions?.length ?? 0) >= 100) return;
        onMention(text, token.start, token.end, {
            uid: row.sourceId,
            pos: token.start,
            len: label.length,
        });
        const caret = token.start + label.length + 1;
        setToken(null);
        requestAnimationFrame(() => {
            if (!node.isConnected) return;
            node.focus();
            node.setSelectionRange(caret, caret);
        });
    }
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
        <div className="relative">
            {options.length > 0 && (
                <ul
                    id={pickerId}
                    role="listbox"
                    aria-label="Chọn người được nhắc đến"
                    className="absolute bottom-full z-30 mb-1 max-h-64 w-full max-w-80 overflow-auto rounded-xl border border-[var(--control-border)] bg-[var(--surface-raised)] p-1 text-[var(--ink)] shadow-lg"
                >
                    {options.map((row, index) => (
                        <li
                            key={row.sourceId}
                            id={`${pickerId}-${index}`}
                            role="option"
                            aria-selected={index === active}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => select(index)}
                            className={`cursor-pointer truncate rounded-lg px-2 py-1.5 text-sm ${index === active ? "bg-[var(--selected)]" : "hover:bg-[var(--selected)]"}`}
                        >
                            {row.name}
                        </li>
                    ))}
                </ul>
            )}
            <textarea
                ref={input}
                id="draft"
                aria-label="Bản nháp riêng cho hội thoại"
                rows={1}
                placeholder="Nhập tin nhắn…"
                value={value}
                disabled={disabled}
                maxLength={8000}
                aria-controls={options.length ? pickerId : undefined}
                aria-activedescendant={
                    options[active] ? `${pickerId}-${active}` : undefined
                }
                onBlur={() => setToken(null)}
                onClick={(event) =>
                    updateToken(
                        event.currentTarget.value,
                        event.currentTarget.selectionStart,
                    )
                }
                onChange={(event) => {
                    const node = event.currentTarget;
                    onChange(node.value, node.selectionStart);
                    updateToken(node.value, node.selectionStart);
                }}
                onKeyDown={(event) => {
                    if (
                        options.length &&
                        !event.nativeEvent.isComposing &&
                        event.nativeEvent.keyCode !== 229
                    ) {
                        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                            event.preventDefault();
                            const next =
                                (active +
                                    (event.key === "ArrowDown" ? 1 : -1) +
                                    options.length) %
                                options.length;
                            setActive(next);
                            document
                                .getElementById(`${pickerId}-${next}`)
                                ?.scrollIntoView?.({ block: "nearest" });
                            return;
                        }
                        if (
                            event.key === "Escape" ||
                            (event.key === "Enter" && !event.ctrlKey)
                        ) {
                            event.preventDefault();
                            if (event.key === "Escape") setToken(null);
                            else select(active);
                            return;
                        }
                    }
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
                        onChange(next, start + 1);
                        setToken(null);
                        requestAnimationFrame(() => {
                            if (node.isConnected)
                                node.setSelectionRange(start + 1, start + 1);
                        });
                        return;
                    }
                    event.preventDefault();
                    onSend();
                }}
                className="block max-h-60 min-h-12 w-full resize-none rounded-xl bg-[var(--conversation-composer-input,transparent)] px-2 pl-4 py-3 text-[14px] leading-6 text-[var(--ink)] outline-none placeholder:text-[var(--ink-subtle)]"
            />
        </div>
    );
}
