const pageSize = 100;
const maxPages = 20;

export async function readZaloAliases(api, signal) {
  const rows = new Map();
  let snapshotTime;
  for (let page = 1; page <= maxPages; page++) {
    signal.throwIfAborted();
    const result = await api.getAliasList(pageSize, page);
    signal.throwIfAborted();
    if (
      !Array.isArray(result?.items) ||
      result.items.length > pageSize ||
      typeof result.updateTime !== "string" ||
      !result.updateTime ||
      (snapshotTime !== undefined && snapshotTime !== result.updateTime)
    )
      throw Error("ALIAS_SNAPSHOT_INVALID");
    snapshotTime = result.updateTime;
    for (const item of result.items) {
      if (
        typeof item?.userId !== "string" ||
        !/^[1-9][0-9]{0,31}$/.test(item.userId) ||
        rows.has(item.userId) ||
        typeof item.alias !== "string" ||
        !item.alias.trim() ||
        Buffer.byteLength(item.alias) > 1024 ||
        /\p{Cc}/u.test(item.alias)
      )
        throw Error("ALIAS_ROW_INVALID");
      rows.set(item.userId, item.alias.trim());
    }
    if (result.items.length < pageSize)
      return [...rows].map(([sourceId, alias]) => ({ sourceId, alias }));
  }
  throw Error("ALIAS_PAGE_LIMIT");
}
