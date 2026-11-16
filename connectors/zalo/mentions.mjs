export function validMentions(body, rows) {
  let previousEnd = 0;
  return (
    Array.isArray(rows) &&
    rows.length <= 100 &&
    rows.every((row) => {
      if (
        !row ||
        typeof row.uid !== "string" ||
        !/^(?:-1|[1-9][0-9]{0,31})$/.test(row.uid) ||
        !Number.isSafeInteger(row.pos) ||
        !Number.isSafeInteger(row.len) ||
        row.pos < previousEnd ||
        row.len < 2
      )
        return false;
      const end = row.pos + row.len;
      if (
        end > body.length ||
        body[row.pos] !== "@" ||
        /[\uDC00-\uDFFF]/.test(body[end] ?? "")
      )
        return false;
      previousEnd = end;
      return true;
    })
  );
}

export function incomingMentions(body, source) {
  if (!Array.isArray(source) || source.length > 100) return [];
  if (source.some((row) => !row || row.type !== (row.uid === "-1" ? 1 : 0)))
    return [];
  const rows = source
    .map(({ uid, pos, len }) => ({ uid, pos, len }))
    .sort((a, b) => a.pos - b.pos);
  return validMentions(body, rows) ? rows : [];
}
