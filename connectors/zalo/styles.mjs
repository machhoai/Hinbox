const styleTokens =
  /^(?:[bius]|f_(?:13|18|20)|c_(?:db342e|f27806|f7b503|15a85f)|lst_[12]|ind_[1-5]0)$/;

export function validStyles(body, styles) {
  return (
    Array.isArray(styles) &&
    styles.length <= 2048 &&
    styles.every((style) => {
      if (!style || typeof style !== "object") return false;
      const { start, len, st } = style;
      return (
        Object.keys(style).length === 3 &&
        Number.isInteger(start) &&
        start >= 0 &&
        Number.isInteger(len) &&
        len > 0 &&
        start + len <= body.length &&
        [start, start + len].every(
          (offset) =>
            !(
              body.charCodeAt(offset) >= 0xdc00 &&
              body.charCodeAt(offset) <= 0xdfff
            ),
        ) &&
        typeof st === "string" &&
        styleTokens.test(st)
      );
    })
  );
}

export function incomingStyles(body, properties) {
  if (typeof properties === "string" && properties.length <= 100000) {
    try {
      properties = JSON.parse(properties);
    } catch {
      return undefined;
    }
  }
  const source =
    properties?.styles ?? (Array.isArray(properties) ? properties : undefined);
  if (!Array.isArray(source) || source.length > 2048) return;
  const styles = source.flatMap((row) => {
    if (typeof row?.st !== "string" || row.st.length > 140) return [];
    return row.st
      .split(",")
      .map((st) => ({ start: row.start, len: row.len, st: st.trim() }))
      .filter((part) => validStyles(body, [part]));
  });
  if (styles.length && styles.length <= 2048) return styles;
}

export function providerStyles(body, styles) {
  const groups = new Map();
  for (const { start, len: size, st } of styles) {
    // Zalo's paragraph ranges end before the line break.
    const len =
      (st.startsWith("lst_") || st.startsWith("ind_")) &&
      body[start + size - 1] === "\n"
        ? size - 1
        : size;
    const key = `${start}:${len}`;
    const row = groups.get(key);
    if (row) row.st += `,${st}`;
    else groups.set(key, { start, len, st });
  }
  return [...groups.values()].sort((a, b) => a.start - b.start);
}
