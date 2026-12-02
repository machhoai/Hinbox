import { useCallback, useEffect, useEffectEvent, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import type { Mention } from "../contracts";
import { api } from "../api";
import { activeDraftFormats, adjacentDraftCharacter, draftLineBreak, draftParts, editAcrossMarkers, formatDraft, type ComposerFormat, type DraftEdit, type DraftReplacement, type TextFormat } from "../composer-format";
import { GlassLayer, type GlassOptics } from "./liquid-glass/glass-layer";
import { readRichDraft, richDraftRange, richDraftSelection, setRichDraftSelection, syncRichDraft } from "./composer-rich-field";
import { alignZaloBlocks, applyZaloStyle, changeZaloBlock, editZaloStyles, zaloActive, zaloInlineMarks, zaloTextEdit, type ZaloCommand, type ZaloStyle, type ZaloToken } from "../zalo-format";

const composerGlassOptics: GlassOptics = {
    outlineAlpha: 0.13,
    outlineWidth: 0.85,
    inner: 0.25,
    reflection: 0.25,
    caustic: 0.25,
    rim: 0.75,
    mirror: 0.25,
    shadow: 0,
};
const maxDraftLength = 8000;
const composerTextClass = "w-full py-3 pr-2 pl-4 text-[14px] leading-6 [overflow-wrap:break-word] [scrollbar-gutter:stable]";

export type ComposerInputHandle = { applyFormat: (format: ComposerFormat) => void; applyZaloFormat: (command: ZaloCommand) => void };
type ZaloSnapshot = { text: string; styles: ZaloStyle[]; start: number; end: number; mentions?: Mention[] };

export function ComposerInput({
    ref,
    expanded = false,
    onOpenFormatting,
    onActiveFormats,
    zaloStyles,
    onZaloStyles,
    onZaloActive,
    onToggleFormatting,
    draftRevision,
    value,
    disabled,
    onChange,
    onSend,
    mentionGroup,
    mentionEveryone = true,
    mentions,
    onMention,
}: {
    ref?: Ref<ComposerInputHandle>;
    expanded?: boolean;
    onOpenFormatting?: () => void;
    onActiveFormats?: (formats: TextFormat[]) => void;
    zaloStyles?: ZaloStyle[];
    onZaloStyles?: (styles: ZaloStyle[], text: string, caret: number, edits?: DraftReplacement[], mentions?: Mention[]) => void;
    onZaloActive?: (formats: ZaloToken[]) => void;
    onToggleFormatting?: () => void;
    draftRevision?: number;
    value: string;
    disabled: boolean;
    onChange: (text: string, caret?: number, replacements?: DraftReplacement[]) => void;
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
    const richInput = useRef<HTMLDivElement>(null);
    const sizeProbe = useRef<HTMLDivElement>(null);
    const lastSelection = useRef({ start: 0, end: 0 });
    const previousExpanded = useRef(expanded);
    const activeKey = useRef("");
    const composing = useRef(false);
    const typingMarks = useRef<{ caret: number; marks: ZaloToken[] } | null>(null);
    const zaloHistory = useRef<{ undo: ZaloSnapshot[]; redo: ZaloSnapshot[] }>({ undo: [], redo: [] });
    useLayoutEffect(() => {
        typingMarks.current = null;
        zaloHistory.current = { undo: [], redo: [] };
    }, [draftRevision]);
    const pendingEdit = useRef<{ start: number; end: number; scrollHeight: number; scrollTop: number } | null>(null);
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
    function currentField() {
        return expanded ? richInput.current : input.current;
    }
    function getSelection(node: HTMLTextAreaElement | HTMLDivElement) {
        return node instanceof HTMLTextAreaElement
            ? { start: node.selectionStart, end: node.selectionEnd }
            : richDraftSelection(node) ?? lastSelection.current;
    }
    function setSelection(node: HTMLTextAreaElement | HTMLDivElement, start: number, end: number) {
        lastSelection.current = { start, end };
        if (node instanceof HTMLTextAreaElement) node.setSelectionRange(start, end);
        else setRichDraftSelection(node, start, end);
    }
    const reportFormats = useCallback((text: string, start: number, end: number) => {
        if (zaloStyles) {
            const pending = typingMarks.current;
            if (pending && (start !== end || start !== pending.caret)) typingMarks.current = null;
            const marks = expanded ? typingMarks.current?.marks ?? zaloActive(zaloStyles, start, end, text) : [];
            const key = marks.join(" ");
            if (activeKey.current !== key) { activeKey.current = key; onZaloActive?.(marks); }
            return;
        }
        const formats = expanded && onActiveFormats ? activeDraftFormats(text, start, end) : [];
        const key = formats.join(" ");
        if (activeKey.current === key) return;
        activeKey.current = key;
        onActiveFormats?.(formats);
    }, [expanded, onActiveFormats, onZaloActive, zaloStyles]);
    useEffect(() => {
        const node = richInput.current;
        if (!expanded || !node) return;
        function selectionChanged() {
            if (!node || composing.current) return;
            const selection = richDraftSelection(node);
            if (!selection) return;
            lastSelection.current = selection;
            reportFormats(readRichDraft(node), selection.start, selection.end);
        }
        node.ownerDocument.addEventListener("selectionchange", selectionChanged);
        return () => node.ownerDocument.removeEventListener("selectionchange", selectionChanged);
    }, [expanded, reportFormats]);
    function select(index: number) {
        const row = options[index];
        const node = currentField();
        if (!row || !token || !node || !onMention) return;
        const label = `@${row.name}`;
        const text =
            value.slice(0, token.start) + label + " " + value.slice(token.end);
        if (text.length > maxDraftLength || (mentions?.length ?? 0) >= 100) return;
        onMention(text, token.start, token.end, {
            uid: row.sourceId,
            pos: token.start,
            len: label.length,
        });
        const caret = token.start + label.length + 1;
        setToken(null);
        pendingEdit.current = { start: caret, end: caret, scrollHeight: node.scrollHeight, scrollTop: node.scrollTop };
        node.focus();
    }
    function rememberZalo(node: HTMLTextAreaElement | HTMLDivElement, styles: ZaloStyle[]) {
        const history = zaloHistory.current;
        history.undo.push({ text: value, styles, mentions, ...getSelection(node) });
        if (history.undo.length > 100) history.undo.shift();
        history.redo = [];
    }
    function updateZaloText(node: HTMLTextAreaElement | HTMLDivElement, text: string, caret: number, edits: DraftReplacement[]) {
        if (!zaloStyles || !onZaloStyles) return;
        rememberZalo(node, zaloStyles);
        const edit = edits[0];
        const marks = expanded ? typingMarks.current?.marks ?? zaloActive(zaloStyles, edit.start, edit.start, value) : [];
        if (typingMarks.current || edit.text.endsWith("\n")) typingMarks.current = { caret, marks };
        onZaloStyles(alignZaloBlocks(text, editZaloStyles(zaloStyles, edits, marks)), text, caret, edits);
    }
    function applyEdit(node: HTMLTextAreaElement | HTMLDivElement, edit: DraftEdit) {
        const previous = node instanceof HTMLTextAreaElement ? node.value : readRichDraft(node);
        const text = edit.replacements.reduceRight(
            (body, row) => body.slice(0, row.start) + row.text + body.slice(row.end),
            previous,
        );
        if (text.length > maxDraftLength) return;
        if (text === previous) {
            setSelection(node, edit.start, edit.end);
            reportFormats(text, edit.start, edit.end);
        } else {
            pendingEdit.current = {
                start: edit.start, end: edit.end, scrollHeight: node.scrollHeight, scrollTop: node.scrollTop,
            };
            if (zaloStyles && onZaloStyles) updateZaloText(node, text, edit.end, edit.replacements);
            else onChange(text, edit.end, edit.replacements);
        }
        setToken(null);
    }
    const preserveMarkers = useEffectEvent((node: HTMLDivElement, event: InputEvent) => {
        if (event.isComposing || composing.current || !event.cancelable ||
            (!event.inputType.startsWith("delete") && event.inputType !== "insertText")) return;
        const target = event.getTargetRanges?.()[0];
        if (!target || target.collapsed || !node.contains(target.startContainer) || !node.contains(target.endContainer)) return;
        let { start, end } = richDraftRange(node, target);
        const previous = readRichDraft(node);
        if (!node.querySelector("[data-draft-format][hidden]")) return;
        if (start === end) {
            if (event.inputType !== "deleteContentBackward" && event.inputType !== "deleteContentForward") return;
            const adjacent = adjacentDraftCharacter(previous, start, event.inputType === "deleteContentBackward");
            if (!adjacent) {
                event.preventDefault();
                return;
            }
            ({ start, end } = adjacent);
        }
        // Native deletion can drop a hidden delimiter when it joins two text spans.
        const text = event.data ?? "";
        const caret = start + text.length;
        event.preventDefault();
        applyEdit(node, editAcrossMarkers(previous, start, end, text) ?? {
            replacements: [{ start, end, text }], start: caret, end: caret,
        });
    });
    useEffect(() => {
        const node = richInput.current;
        if (!expanded || !node) return;
        const beforeInput = (event: InputEvent) => preserveMarkers(node, event);
        node.addEventListener("beforeinput", beforeInput);
        return () => node.removeEventListener("beforeinput", beforeInput);
    }, [expanded]);
    function applyFormat(format: ComposerFormat) {
        const node = currentField();
        if (disabled || !node) return;
        const { start, end } = getSelection(node);
        lastSelection.current = { start, end };
        if (!expanded) onOpenFormatting?.();
        node.focus({ preventScroll: true });
        const text = node instanceof HTMLTextAreaElement ? node.value : readRichDraft(node);
        applyEdit(node, formatDraft(text, start, end, format));
    }
    function applyZaloFormat(command: ZaloCommand) {
        const node = currentField();
        if (!zaloStyles || !onZaloStyles || disabled || !node) return;
        const { start, end } = getSelection(node);
        lastSelection.current = { start, end };
        if (!expanded) onOpenFormatting?.();
        node.focus({ preventScroll: true });
        if (command === "undo" || command === "redo") {
            const other = command === "undo" ? "redo" : "undo";
            const history = zaloHistory.current;
            const next = history[command].pop();
            if (!next) return;
            history[other].push({ text: value, styles: zaloStyles, mentions, start, end });
            typingMarks.current = null;
            pendingEdit.current = { start: next.start, end: next.end, scrollHeight: node.scrollHeight, scrollTop: node.scrollTop };
            onZaloStyles(next.styles, next.text, next.end, undefined, next.mentions);
            return;
        }
        const blockCommand = command === "lst_1" || command === "lst_2" || command === "indent" || command === "outdent";
        if (start === end && (!blockCommand || (start === value.length && (start === 0 || value.endsWith("\n"))))) {
            const active = typingMarks.current?.marks ?? zaloActive(zaloStyles, start, end, value);
            const marks = blockCommand ? changeZaloBlock(command, active) : zaloInlineMarks(command, active);
            typingMarks.current = { caret: start, marks };
            if (node instanceof HTMLDivElement && syncRichDraft(node, value, zaloStyles, marks)) setSelection(node, start, end);
            activeKey.current = marks.join(" ");
            onZaloActive?.(marks);
            return;
        }
        rememberZalo(node, zaloStyles);
        typingMarks.current = null;
        pendingEdit.current = { start, end, scrollHeight: node.scrollHeight, scrollTop: node.scrollTop };
        onZaloStyles(applyZaloStyle(value, zaloStyles, start, end, command), value, end);
    }
    useImperativeHandle(ref, () => ({
        applyFormat,
        applyZaloFormat,
    }));
    useLayoutEffect(() => {
        const probe = sizeProbe.current;
        const host = probe?.parentElement;
        if (!probe || !host || typeof ResizeObserver === "undefined") return;
        const updateHeight = () => host.style.setProperty("--composer-height", `${probe.offsetHeight}px`);
        updateHeight();
        const observer = new ResizeObserver(updateHeight);
        observer.observe(probe);
        return () => observer.disconnect();
    }, []);
    useLayoutEffect(() => {
        const node = expanded ? richInput.current : input.current;
        if (!node) return;
        const edit = pendingEdit.current;
        const switched = previousExpanded.current !== expanded;
        previousExpanded.current = expanded;
        const selection = edit ?? (node instanceof HTMLTextAreaElement ? undefined : richDraftSelection(node)) ?? lastSelection.current;
        if (!value && !edit && !switched && typingMarks.current?.caret) typingMarks.current = null;
        const changed = node instanceof HTMLTextAreaElement || composing.current ? false : syncRichDraft(node, value, zaloStyles, typingMarks.current?.marks);
        const start = Math.min(selection.start, value.length);
        const end = Math.min(selection.end, value.length);
        pendingEdit.current = null;
        if (switched && !disabled) node.focus({ preventScroll: true });
        if (switched || edit || (changed && node === node.ownerDocument.activeElement)) {
            lastSelection.current = { start, end };
            if (node instanceof HTMLTextAreaElement) node.setSelectionRange(start, end);
            else setRichDraftSelection(node, start, end);
        }
        if (edit) node.scrollTop = start === value.length
            ? node.scrollHeight
            : edit.scrollTop + Math.max(0, node.scrollHeight - edit.scrollHeight);
        reportFormats(value, start, end);
    }, [disabled, expanded, reportFormats, value, zaloStyles]);

    function handleRichInput(node: HTMLDivElement) {
        if (composing.current) return;
        const text = readRichDraft(node);
        const selection = getSelection(node);
        if (text.length > maxDraftLength) {
            syncRichDraft(node, value, zaloStyles, typingMarks.current?.marks);
            setSelection(node, Math.min(selection.start, value.length), Math.min(selection.end, value.length));
            return;
        }
        lastSelection.current = selection;
        if (text !== value) {
            if (zaloStyles) updateZaloText(node, text, selection.start, [zaloTextEdit(value, text, selection.start)]);
            else onChange(text, selection.start);
        } else if (syncRichDraft(node, value, zaloStyles, typingMarks.current?.marks)) setSelection(node, selection.start, selection.end);
        updateToken(text, selection.start);
        if (!zaloStyles) reportFormats(text, selection.start, selection.end);
    }

    function handleKey(event: KeyboardEvent<HTMLTextAreaElement | HTMLDivElement>) {
        if (event.nativeEvent.isComposing || composing.current || event.nativeEvent.keyCode === 229) return;
        const key = event.key.toLowerCase();
        if (zaloStyles && (event.ctrlKey || event.metaKey) && !event.altKey) {
            if (key === "x" && event.shiftKey) { event.preventDefault(); onToggleFormatting?.(); return; }
            const command = key === "z" && expanded ? (event.shiftKey ? "redo" : "undo") : !event.shiftKey ? ({ b: "b", i: "i", u: "u" } as const)[key as "b" | "i" | "u"] : undefined;
            if (command) { event.preventDefault(); if (!event.repeat) applyZaloFormat(command); return; }
        }
        if (onOpenFormatting && event.ctrlKey && !event.altKey && !event.shiftKey && (key === "b" || key === "i")) {
            event.preventDefault();
            if (!event.repeat) applyFormat(key === "b" ? "bold" : "italic");
            return;
        }
        if (options.length) {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const next = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
                setActive(next);
                document.getElementById(`${pickerId}-${next}`)?.scrollIntoView?.({ block: "nearest" });
                return;
            }
            if (event.key === "Escape" || (event.key === "Enter" && !event.ctrlKey && !event.shiftKey)) {
                event.preventDefault();
                if (event.key === "Escape") setToken(null);
                else select(active);
                return;
            }
        }
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (event.ctrlKey || event.shiftKey || expanded) {
            const node = event.currentTarget;
            const { start, end } = getSelection(node);
            const text = node instanceof HTMLTextAreaElement ? node.value : readRichDraft(node);
            if (zaloStyles && expanded && !event.shiftKey && start === end && start === text.length && (!text || text.endsWith("\n"))) {
                const marks = typingMarks.current?.marks ?? zaloActive(zaloStyles, start, end, text);
                const list = marks.find((mark) => mark === "lst_1" || mark === "lst_2");
                if (list) { applyZaloFormat(list); return; }
            }
            applyEdit(node, draftLineBreak(text, start, end, !zaloStyles && expanded && !event.shiftKey));
        } else {
            onSend();
        }
    }
    return (
        <div data-glass-host="" className="conversation-composer-input relative isolate h-[var(--composer-height,auto)] rounded-[24px] transition-[height] duration-200 ease-out motion-reduce:transition-none">
            <GlassLayer tint={0.45} blur={3.5} optics={composerGlassOptics} swell={false} restHeight={48} slack={{ y: 192 }} />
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
            {/* Keep the final empty line in the layout, including drafts made only of line breaks. */}
            <div ref={sizeProbe} aria-hidden="true" className={`${composerTextClass} invisible overflow-hidden whitespace-pre-wrap ${expanded ? "h-[min(15rem,38dvh)]" : "max-h-60 min-h-12"}`}>
                {value + "\u200b"}
            </div>
            <textarea
                ref={input}
                id={expanded ? undefined : "draft"}
                hidden={expanded}
                aria-label="Bản nháp riêng cho hội thoại"
                rows={1}
                placeholder="Nhập tin nhắn…"
                value={value}
                disabled={disabled}
                maxLength={maxDraftLength}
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
                    lastSelection.current = getSelection(node);
                    if (zaloStyles) updateZaloText(node, node.value, node.selectionStart, [zaloTextEdit(value, node.value, node.selectionStart)]);
                    else onChange(node.value, node.selectionStart);
                    updateToken(node.value, node.selectionStart);
                }}
                onSelect={(event) => { lastSelection.current = getSelection(event.currentTarget); }}
                onKeyDown={handleKey}
                className={`${composerTextClass} absolute inset-0 h-full resize-none overflow-y-auto overscroll-y-contain rounded-[inherit] bg-transparent text-[var(--ink)] outline-none placeholder:text-[var(--ink-subtle)]`}
            />
            {expanded && (
                <div
                    id="draft"
                    ref={richInput}
                    role="textbox"
                    aria-label="Bản nháp riêng cho hội thoại"
                    aria-multiline="true"
                    aria-disabled={disabled}
                    aria-controls={options.length ? pickerId : undefined}
                    aria-activedescendant={options[active] ? `${pickerId}-${active}` : undefined}
                    contentEditable={!disabled}
                    data-placeholder={(zaloStyles ? value.length : draftParts(value).some((part) => !part.marker && part.text.length)) ? undefined : "Nhập tin nhắn…"}
                    onBlur={() => setToken(null)}
                    onClick={(event) => {
                        const node = event.currentTarget;
                        const text = readRichDraft(node);
                        const { start, end } = getSelection(node);
                        lastSelection.current = { start, end };
                        reportFormats(text, start, end);
                        updateToken(text, start);
                    }}
                    onInput={(event) => handleRichInput(event.currentTarget)}
                    onCompositionStart={() => { composing.current = true; }}
                    onCompositionEnd={(event) => {
                        composing.current = false;
                        handleRichInput(event.currentTarget);
                    }}
                    onPaste={(event) => {
                        event.preventDefault();
                        const node = event.currentTarget;
                        const { start, end } = getSelection(node);
                        const text = event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
                        const caret = start + text.length;
                        applyEdit(node, (!zaloStyles ? editAcrossMarkers(readRichDraft(node), start, end, text) : undefined) ?? {
                            replacements: [{ start, end, text }], start: caret, end: caret,
                        });
                    }}
                    onDrop={(event) => event.preventDefault()}
                    onKeyDown={handleKey}
                    className={`${composerTextClass} composer-rich-field absolute inset-0 h-full overflow-y-auto overscroll-y-contain rounded-[inherit] whitespace-pre-wrap text-[var(--ink)] outline-none`}
                />
            )}
        </div>
    );
}
