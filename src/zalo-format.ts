import { z } from "zod";
import type { DraftReplacement } from "./composer-format";

export const zaloColors = [
  ["black", "Đen", "#050a19"],
  ["c_db342e", "Đỏ", "#db342e"],
  ["c_f27806", "Cam", "#f27806"],
  ["c_f7b503", "Vàng", "#f7b503"],
  ["c_15a85f", "Xanh lá", "#15a85f"],
] as const;
export const zaloSizes = [
  ["f_13", "Nhỏ"],
  ["normal-size", "Trung bình"],
  ["f_18", "Lớn"],
  ["f_20", "Rất lớn"],
] as const;
const tokens = [
  "b",
  "i",
  "u",
  "s",
  "f_13",
  "f_18",
  "f_20",
  "c_db342e",
  "c_f27806",
  "c_f7b503",
  "c_15a85f",
  "lst_1",
  "lst_2",
  "ind_10",
  "ind_20",
  "ind_30",
  "ind_40",
  "ind_50",
] as const;
export const ZaloStyles = z
  .array(
    z.object({
      start: z.number().int().nonnegative(),
      len: z.number().int().positive(),
      st: z.enum(tokens),
    }),
  )
  .max(2048);
export type ZaloStyle = z.infer<typeof ZaloStyles>[number];
export type ZaloToken = ZaloStyle["st"];
export type ZaloCommand =
  | ZaloToken
  | "black"
  | "normal-size"
  | "indent"
  | "outdent"
  | "clear"
  | "undo"
  | "redo";

function block(token: ZaloToken) {
  return token.startsWith("lst_") || token.startsWith("ind_");
}
function covers(row: ZaloStyle, start: number, end: number) {
  return row.start <= start && row.start + row.len >= end;
}

export function normalizeZaloStyles(styles: ZaloStyle[]) {
  const result: ZaloStyle[] = [];
  for (const st of tokens) {
    let last: ZaloStyle | undefined;
    for (const row of styles
      .filter((style) => style.st === st && style.len > 0)
      .sort((a, b) => a.start - b.start)) {
      if (!block(st) && last && row.start <= last.start + last.len) {
        last.len =
          Math.max(last.start + last.len, row.start + row.len) - last.start;
      } else {
        last = { ...row };
        result.push(last);
      }
    }
  }
  return result;
}

export function zaloTextEdit(
  before: string,
  after: string,
  caret?: number,
): DraftReplacement {
  let start = 0;
  let end = before.length;
  let nextEnd = after.length;
  while (
    start < Math.min(end, nextEnd, caret ?? nextEnd) &&
    before[start] === after[start]
  )
    start++;
  while (
    end > start &&
    nextEnd > Math.max(start, caret ?? start) &&
    before[end - 1] === after[nextEnd - 1]
  ) {
    end--;
    nextEnd--;
  }
  const splitsCharacter = (text: string, offset: number) =>
    text.charCodeAt(offset) >= 0xdc00 && text.charCodeAt(offset) <= 0xdfff;
  if (
    start > 0 &&
    (splitsCharacter(before, start) || splitsCharacter(after, start))
  )
    start--;
  if (splitsCharacter(before, end) || splitsCharacter(after, nextEnd)) {
    end++;
    nextEnd++;
  }
  return { start, end, text: after.slice(start, nextEnd) };
}

export function editZaloStyles(
  styles: ZaloStyle[],
  edits: DraftReplacement[],
  marks?: ZaloToken[],
) {
  let next = styles;
  for (const { start, end, text } of edits.slice().reverse()) {
    const delta = text.length - (end - start);
    next = next.flatMap((row) => {
      const limit = row.start + row.len;
      if (
        block(row.st) &&
        row.start <= start &&
        limit >= end &&
        start < limit
      ) {
        return [{ ...row, len: row.len + delta }];
      }
      if (limit <= start) return [row];
      if (row.start >= end) return [{ ...row, start: row.start + delta }];
      return [
        { ...row, len: Math.max(0, start - row.start) },
        { ...row, start: start + text.length, len: Math.max(0, limit - end) },
      ];
    });
    if (text)
      next.push(
        ...(marks ?? []).map((st) => ({ start, len: text.length, st })),
      );
  }
  return normalizeZaloStyles(next);
}

export function zaloActive(
  styles: ZaloStyle[],
  start: number,
  end: number,
  body: string,
) {
  const previous = start > 0 && body[start - 1] !== "\n";
  return tokens.filter((st) =>
    styles.some(
      (row) =>
        row.st === st &&
        (start === end && block(st)
          ? row.start <= start &&
            (start < row.start + row.len ||
              (previous && start === row.start + row.len))
          : covers(
              row,
              start === end && previous ? start - 1 : start,
              start === end && !previous ? start + 1 : end,
            )),
    ),
  );
}

export function changeZaloBlock(
  command: "lst_1" | "lst_2" | "indent" | "outdent",
  marks: ZaloToken[],
) {
  const list = command.startsWith("lst_");
  const prefix = list ? "lst_" : "ind_";
  const current = marks.find((mark) => mark.startsWith(prefix));
  const depth = Math.max(
    0,
    Math.min(
      50,
      Number(current?.slice(4) ?? 0) + (command === "indent" ? 10 : -10),
    ),
  );
  const token = list
    ? current === command
      ? undefined
      : (command as ZaloToken)
    : depth
      ? (`ind_${depth}` as ZaloToken)
      : undefined;
  return [
    ...marks.filter((mark) => !mark.startsWith(prefix)),
    ...(token ? [token] : []),
  ];
}

export function alignZaloBlocks(body: string, styles: ZaloStyle[]) {
  if (!styles.some(({ st }) => block(st))) return styles;
  const result = styles.filter(({ st }) => !block(st));
  const blocks = styles.filter(({ st }) => block(st));
  for (let start = 0; start < body.length;) {
    const newline = body.indexOf("\n", start);
    const end = newline === -1 ? body.length : newline + 1;
    for (const prefix of ["lst_", "ind_"]) {
      const row = blocks.find(
        ({ st, start: from, len }) =>
          st.startsWith(prefix) && from < end && from + len > start,
      );
      if (row) result.push({ start, len: end - start, st: row.st });
    }
    start = end;
  }
  return normalizeZaloStyles(result);
}

export function zaloInlineMarks(command: ZaloCommand, active: ZaloToken[]) {
  if (command === "clear") return active.filter(block);
  const prefix =
    command === "black"
      ? "c_"
      : command === "normal-size"
        ? "f_"
        : command.slice(0, 2);
  if (prefix === "c_" || prefix === "f_") {
    return [
      ...active.filter((mark) => !mark.startsWith(prefix)),
      ...(command === "black" || command === "normal-size"
        ? []
        : [command as ZaloToken]),
    ];
  }
  const token = command as ZaloToken;
  return active.includes(token)
    ? active.filter((mark) => mark !== token)
    : [...active, token];
}

export function applyZaloStyle(
  body: string,
  styles: ZaloStyle[],
  start: number,
  end: number,
  command: ZaloCommand,
) {
  const active = zaloActive(styles, start, end, body);
  function apply(
    from: number,
    to: number,
    remove: (token: ZaloToken) => boolean,
    added: ZaloToken[],
  ) {
    styles = styles.flatMap((row) => {
      const limit = row.start + row.len;
      if (!remove(row.st) || limit <= from || row.start >= to) return [row];
      return [
        { ...row, len: Math.max(0, from - row.start) },
        { ...row, start: to, len: Math.max(0, limit - to) },
      ];
    });
    styles.push(...added.map((st) => ({ start: from, len: to - from, st })));
  }
  if (
    command === "lst_1" ||
    command === "lst_2" ||
    command === "indent" ||
    command === "outdent"
  ) {
    const lineEnd = end > start && body[end - 1] === "\n" ? end - 1 : end;
    const lines: { from: number; to: number; marks: ZaloToken[] }[] = [];
    const list = command === "lst_1" || command === "lst_2";
    const prefix = list ? "lst_" : "ind_";
    for (
      let from = start === 0 ? 0 : body.lastIndexOf("\n", start - 1) + 1;
      from <= lineEnd;
    ) {
      const next = body.indexOf("\n", from);
      const to = next < 0 ? body.length : next + 1;
      if (to === from) break;
      const marks = styles
        .filter(
          (row) =>
            row.st.startsWith(prefix) &&
            row.start < to &&
            row.start + row.len > from,
        )
        .map(({ st }) => st);
      lines.push({ from, to, marks });
      from = to;
    }
    const removeList =
      list && lines.every(({ marks }) => marks.includes(command));
    for (const { from, to, marks } of lines) {
      apply(
        from,
        to,
        (mark) => mark.startsWith(prefix),
        list ? (removeList ? [] : [command]) : changeZaloBlock(command, marks),
      );
    }
  } else if (end > start) {
    const next = zaloInlineMarks(command, active);
    const remove = (mark: ZaloToken) =>
      !block(mark) &&
      (command === "clear" ||
        mark === command ||
        ((command === "black" || command.startsWith("c_")) &&
          mark.startsWith("c_")) ||
        ((command === "normal-size" || command.startsWith("f_")) &&
          mark.startsWith("f_")));
    apply(start, end, remove, next.filter(remove));
  }
  return normalizeZaloStyles(styles);
}

export function zaloDisplayMarks(marks: ZaloToken[]) {
  const textMarks: Partial<Record<ZaloToken, string>> = {
    b: "bold",
    i: "italic",
    u: "underline",
    s: "strike",
  };
  return marks.map((mark) => textMarks[mark] ?? mark);
}

export function zaloParts(
  body: string,
  styles: ZaloStyle[],
  pending: ZaloToken[] = [],
  extraBoundaries: number[] = [],
) {
  const boundaries = new Set([0, body.length, ...extraBoundaries]);
  for (const row of styles) {
    boundaries.add(row.start);
    boundaries.add(row.start + row.len);
  }
  for (
    let index = body.indexOf("\n");
    index >= 0;
    index = body.indexOf("\n", index + 1)
  )
    boundaries.add(index + 1);
  const sorted = [...boundaries]
    .filter((offset) => offset >= 0 && offset <= body.length)
    .sort((a, b) => a - b);
  let listNumber = 0;
  const parts = sorted.slice(0, -1).map((start, i) => {
    const end = sorted[i + 1];
    const marks = styles
      .filter((row) => covers(row, start, end))
      .map(({ st }) => st);
    const lineStart = !start || body[start - 1] === "\n";
    const prefix = lineStart
      ? marks.includes("lst_2")
        ? `${++listNumber}. `
        : marks.includes("lst_1")
          ? "• "
          : ""
      : "";
    if (lineStart && !marks.includes("lst_2")) listNumber = 0;
    const indent = lineStart
      ? Number(marks.find((mark) => mark.startsWith("ind_"))?.slice(4) ?? 0)
      : 0;
    return { text: body.slice(start, end), marks, prefix, indent };
  });
  if (!body || body.endsWith("\n"))
    parts.push({
      text: "",
      marks: [],
      prefix: pending.includes("lst_2")
        ? `${listNumber + 1}. `
        : pending.includes("lst_1")
          ? "• "
          : "",
      indent: Number(
        pending.find((mark) => mark.startsWith("ind_"))?.slice(4) ?? 0,
      ),
    });
  return parts;
}
