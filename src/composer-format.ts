export type ComposerFormat =
  "bold" | "italic" | "strike" | "monospace" | "code" | "bullet" | "number";
export type DraftReplacement = { start: number; end: number; text: string };
export type DraftEdit = {
  replacements: DraftReplacement[];
  start: number;
  end: number;
};

const markers = { bold: "*", italic: "_", strike: "~", monospace: "`" };
type InlineFormat = keyof typeof markers;
export type TextFormat = InlineFormat | "code";
const formatByMarker: Record<string, TextFormat | undefined> = {
  "*": "bold",
  _: "italic",
  "~": "strike",
  "`": "monospace",
  "```\n": "code",
};
type FormatSpan = {
  format: TextFormat;
  open: number;
  start: number;
  end: number;
  close: number;
  children: FormatSpan[];
};

function delimiter(value: string, marker: string, from: number, limit: number) {
  for (
    let offset = value.indexOf(marker, from);
    offset >= 0 && offset + marker.length <= limit;
    offset = value.indexOf(marker, offset + 1)
  ) {
    if (value[offset - 1] !== "\\") return offset;
  }
  return -1;
}

function parseSpans(
  value: string,
  start = 0,
  end = value.length,
  outer: TextFormat[] = [],
): FormatSpan[] {
  const spans: FormatSpan[] = [];
  const tokens = /```\n|[*_~`]/g;
  tokens.lastIndex = start;
  for (
    let match = tokens.exec(value);
    match && match.index < end;
    match = tokens.exec(value)
  ) {
    if (value[match.index - 1] === "\\") continue;
    const token = match[0];
    const format = formatByMarker[token];
    if (!format || outer.includes(format)) continue;
    const closing = format === "code" ? "\n```" : token;
    const contentStart = match.index + token.length;
    const contentEnd = delimiter(value, closing, contentStart, end);
    if (contentEnd < 0) continue;
    const close = contentEnd + closing.length;
    const children =
      format === "code" || format === "monospace"
        ? []
        : parseSpans(value, contentStart, contentEnd, [...outer, format]);
    spans.push({
      format,
      open: match.index,
      start: contentStart,
      end: contentEnd,
      close,
      children,
    });
    tokens.lastIndex = close;
  }
  return spans;
}

export function draftParts(value: string) {
  const parts: { text: string; formats: TextFormat[]; marker: boolean }[] = [];
  function append(
    start: number,
    end: number,
    spans: FormatSpan[],
    formats: TextFormat[],
  ) {
    for (const span of spans) {
      parts.push({
        text: value.slice(start, span.open),
        formats,
        marker: false,
      });
      parts.push({
        text: value.slice(span.open, span.start),
        formats,
        marker: true,
      });
      append(span.start, span.end, span.children, [...formats, span.format]);
      parts.push({
        text: value.slice(span.end, span.close),
        formats,
        marker: true,
      });
      start = span.close;
    }
    parts.push({ text: value.slice(start, end), formats, marker: false });
  }
  append(0, value.length, parseSpans(value), []);
  return parts;
}

export function visibleDraftText(value: string, start = 0, end = value.length) {
  let offset = 0;
  return draftParts(value)
    .map((part) => {
      const from = Math.max(0, start - offset);
      const to = Math.min(part.text.length, end - offset);
      offset += part.text.length;
      return part.marker || from >= to ? "" : part.text.slice(from, to);
    })
    .join("");
}

export function adjacentDraftCharacter(
  value: string,
  caret: number,
  backward: boolean,
) {
  let offset = 0;
  let adjacent: { start: number; end: number } | undefined;
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  for (const part of draftParts(value)) {
    if (!part.marker && part.text.length) {
      const index = backward
        ? Math.min(part.text.length - 1, caret - offset - 1)
        : Math.max(0, caret - offset);
      const run = segmenter.segment(part.text).containing(index);
      if (run) {
        adjacent = {
          start: offset + run.index,
          end: offset + run.index + run.segment.length,
        };
        if (!backward) break;
      }
    }
    offset += part.text.length;
  }
  return adjacent;
}

export function editAcrossMarkers(
  value: string,
  start: number,
  end: number,
  text: string,
): DraftEdit | undefined {
  let offset = 0;
  let crossesMarker = false;
  let visibleLength = 0;
  let selectedLength = 0;
  const replacements: DraftReplacement[] = [];
  for (const part of draftParts(value)) {
    const from = Math.max(start, offset);
    offset += part.text.length;
    const to = Math.min(end, offset);
    if (!part.marker) visibleLength += part.text.length;
    if (from >= to) continue;
    if (part.marker) {
      crossesMarker = true;
    } else {
      selectedLength += to - from;
      replacements.push({ start: from, end: to, text: "" });
    }
  }
  if (!crossesMarker) return;
  if (selectedLength === visibleLength)
    return replace(0, value.length, text, text.length);
  const first = replacements[0];
  if (!first) return replace(start, start, text, start + text.length);
  first.text = text;
  const caret = first.start + text.length;
  return { replacements, start: caret, end: caret };
}

function spansAt(value: string, start: number, end: number) {
  const active: FormatSpan[] = [];
  let spans = parseSpans(value);
  for (
    let span = spans.find((item) => item.start <= start && item.end >= end);
    span;
    span = spans.find((item) => item.start <= start && item.end >= end)
  ) {
    active.push(span);
    spans = span.children;
  }
  return active;
}

export function activeDraftFormats(
  value: string,
  start: number,
  end: number,
): TextFormat[] {
  return spansAt(value, start, end).map(({ format }) => format);
}

export function emptyDraftFormats(value: string): DraftReplacement[] {
  const empty: DraftReplacement[] = [];
  function hasText(span: FormatSpan): boolean {
    let offset = span.start;
    for (const child of span.children) {
      if (offset < child.open || hasText(child)) return true;
      offset = child.close;
    }
    return offset < span.end;
  }
  function collect(spans: FormatSpan[]) {
    for (const span of spans) {
      if (!hasText(span)) {
        empty.push({ start: span.open, end: span.close, text: "" });
      } else {
        collect(span.children);
      }
    }
  }
  collect(parseSpans(value));
  return empty;
}

function replace(
  start: number,
  end: number,
  text: string,
  caret: number,
): DraftEdit {
  return { replacements: [{ start, end, text }], start: caret, end: caret };
}

function wrap(
  value: string,
  start: number,
  end: number,
  open: string,
  close: string,
): DraftEdit {
  const selected = value.slice(start, end);
  if (
    start >= open.length &&
    value.slice(start - open.length, start) === open &&
    value.slice(end, end + close.length) === close
  ) {
    return {
      replacements: [
        { start: start - open.length, end: start, text: "" },
        { start: end, end: end + close.length, text: "" },
      ],
      start: start - open.length,
      end: end - open.length,
    };
  }
  if (
    selected.length >= open.length + close.length &&
    selected.startsWith(open) &&
    selected.endsWith(close)
  ) {
    return {
      replacements: [
        { start, end: start + open.length, text: "" },
        { start: end - close.length, end, text: "" },
      ],
      start,
      end: end - open.length - close.length,
    };
  }
  const replacements =
    start === end
      ? [{ start, end, text: open + close }]
      : [
          { start, end: start, text: open },
          { start: end, end, text: close },
        ];
  return { replacements, start: start + open.length, end: end + open.length };
}

function lineStart(value: string, offset: number) {
  return offset === 0 ? 0 : value.lastIndexOf("\n", offset - 1) + 1;
}

function lineEnd(value: string, offset: number) {
  const next = value.indexOf("\n", offset);
  return next < 0 ? value.length : next;
}

function listPrefix(line: string) {
  return /^([\t ]*)(?:([•*+-])|(\d{1,9})[.)])(?:[\t ]+|$)/u.exec(line);
}

function formatSpace(character: string | undefined) {
  return character && !/\s/u.test(character) ? " " : "";
}

export function formatDraft(
  value: string,
  start: number,
  end: number,
  format: ComposerFormat,
): DraftEdit {
  if (format !== "code" && format !== "bullet" && format !== "number") {
    const active = spansAt(value, start, end).find(
      (span) => span.format === format,
    );
    if (active) {
      const marker = markers[format];
      const activeOpen = active.open;
      const before = visibleDraftText(value, active.start, start);
      const after = visibleDraftText(value, end, active.end);
      function nestedAt(caret: number) {
        const path = spansAt(value, caret, caret);
        const children = path.slice(
          path.findIndex((span) => span.open === activeOpen) + 1,
        );
        return {
          open: children
            .map((span) => value.slice(span.open, span.start))
            .join(""),
          close: children
            .reverse()
            .map((span) => value.slice(span.end, span.close))
            .join(""),
        };
      }
      if (start === end) {
        const nested = nestedAt(start);
        const pending = nested.open + nested.close;
        if (!before && !after)
          return replace(
            active.open,
            active.close,
            pending,
            active.open + nested.open.length,
          );
        if (!before || !after) {
          const edge = before ? active.close : active.open;
          if (before) {
            const following = value.slice(edge).match(/^[ \t]+/u)?.[0] ?? "";
            const position = edge + following.length;
            const space =
              following || /\s/u.test(value[edge] ?? "")
                ? ""
                : formatSpace(before.at(-1));
            return replace(
              position,
              position,
              space + pending,
              position + space.length + nested.open.length,
            );
          }
          const space = formatSpace(after[0]);
          return replace(
            edge,
            edge,
            pending + space,
            edge + nested.open.length,
          );
        }
        const close = nested.close + marker + formatSpace(before.at(-1));
        return replace(
          start,
          end,
          close + pending + formatSpace(after[0]) + marker + nested.open,
          start + close.length + nested.open.length,
        );
      }
      const leftNested = nestedAt(start);
      const rightNested = nestedAt(end);
      const left = !before
        ? { start: active.open, end: active.start, text: "" }
        : {
            start,
            end: start,
            text: leftNested.close + marker + leftNested.open,
          };
      const right = !after
        ? { start: active.end, end: active.close, text: "" }
        : {
            start: end,
            end,
            text: rightNested.close + marker + rightNested.open,
          };
      const delta = left.text.length - (left.end - left.start);
      return {
        replacements: [left, right],
        start: start + delta,
        end: end + delta,
      };
    }
    if (start === end) {
      const marker = markers[format];
      const space = formatSpace(visibleDraftText(value, 0, start).at(-1));
      return replace(
        start,
        end,
        space + marker + marker,
        start + space.length + marker.length,
      );
    }
    return wrap(value, start, end, markers[format], markers[format]);
  }

  const first = lineStart(value, start);
  const last = lineEnd(
    value,
    end > start && value[end - 1] === "\n" ? end - 1 : end,
  );
  if (format === "code") return wrap(value, first, last, "```\n", "\n```");

  let offset = first;
  const lines = value.slice(first, last).split("\n");
  const rows = lines.flatMap((line) => {
    const position = offset;
    offset += line.length + 1;
    if (!line.trim() && lines.length > 1) return [];
    const prefix = listPrefix(line);
    const indent = prefix?.[1] ?? line.match(/^[\t ]*/u)?.[0] ?? "";
    return [{ position, prefix, indent }];
  });
  const remove = rows.every(
    ({ prefix }) => prefix && Boolean(prefix[3]) === (format === "number"),
  );
  let number = 0;
  const replacements = rows.map(({ position, prefix, indent }) => ({
    start: position + indent.length,
    end: position + (prefix?.[0].length ?? indent.length),
    text: remove ? "" : format === "bullet" ? "• " : `${++number}. `,
  }));
  if (start === end && replacements.length > 0) {
    const edit = replacements[0];
    const caret =
      Math.max(start, edit.end) + edit.text.length - (edit.end - edit.start);
    return { replacements, start: caret, end: caret };
  }
  const delta = replacements.reduce(
    (total, edit) => total + edit.text.length - (edit.end - edit.start),
    0,
  );
  return { replacements, start: first, end: last + delta };
}

export function draftLineBreak(
  value: string,
  start: number,
  end: number,
  continueList: boolean,
): DraftEdit {
  if (continueList) {
    const first = lineStart(value, start);
    const last = lineEnd(value, start);
    const line = value.slice(first, last);
    const prefix = listPrefix(line);
    const insideCode =
      (value.slice(0, first).match(/^```[\t ]*$/gm)?.length ?? 0) % 2 !== 0;
    if (
      !insideCode &&
      prefix &&
      start >= first + prefix[0].length &&
      end <= last
    ) {
      if (!line.slice(prefix[0].length).trim())
        return replace(first, last, "", first);
      const marker = prefix[3] ? `${Number(prefix[3]) + 1}.` : prefix[2];
      const inserted = `\n${prefix[1]}${marker} `;
      const edit = replace(start, end, inserted, start + inserted.length);
      if (prefix[3]) {
        let number = Number(prefix[3]) + 2;
        for (let row = last + 1; row < value.length;) {
          const endOfRow = lineEnd(value, row);
          const next = listPrefix(value.slice(row, endOfRow));
          if (!next?.[3] || next[1] !== prefix[1]) break;
          edit.replacements.push({
            start: row + next[1].length,
            end: row + next[1].length + next[3].length,
            text: String(number++),
          });
          row = endOfRow + 1;
        }
      }
      return edit;
    }
  }
  return replace(start, end, "\n", start + 1);
}
