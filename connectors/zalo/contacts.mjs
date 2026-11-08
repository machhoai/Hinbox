import { normalizeZaloProfile } from "./contact-contract.mjs";

async function bounded(promise, signal, ms) {
  let timer, abort;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        abort = () => reject(new Error("CONTACTS_INTERRUPTED"));
        timer = setTimeout(abort, ms);
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
      }),
    ]);
  } finally {
    clearTimeout(timer);
    if (abort) signal.removeEventListener("abort", abort);
  }
}

export async function streamZaloFriends(
  api,
  requestId,
  emit,
  signal,
  options = {},
) {
  const pageSize = 200;
  const seen = new Set();
  let page = 1;
  try {
    if (!api || signal.aborted) throw new Error("CONTACTS_INTERRUPTED");
    for (; page <= (options.maxPages ?? 500); page++) {
      if (signal.aborted) throw new Error("CONTACTS_INTERRUPTED");
      const rows = await bounded(
        api.getAllFriends(pageSize, page),
        signal,
        options.timeout ?? 20000,
      );
      if (!Array.isArray(rows) || rows.length > pageSize)
        throw new Error("CONTACTS_INVALID");
      const contacts = rows.map((row) => {
        const profile = normalizeZaloProfile(row);
        if (
          profile.displayName.length > 1024 ||
          profile.profileName.length > 1024
        )
          throw new Error("CONTACTS_INVALID");
        return {
          sourceId: profile.sourceId,
          displayName: profile.displayName,
          profileName: profile.profileName,
        };
      });
      let added = 0;
      for (const contact of contacts) {
        if (!seen.has(contact.sourceId)) added++;
        seen.add(contact.sourceId);
      }
      if (contacts.length && !added) throw new Error("CONTACTS_STALLED");
      if (signal.aborted) throw new Error("CONTACTS_INTERRUPTED");
      const done = rows.length < pageSize;
      await emit({ requestId, page, contacts, done, errorCode: null });
      if (done) return;
    }
    throw new Error("CONTACTS_LIMIT");
  } catch (error) {
    if (signal.aborted) return;
    await emit({
      requestId,
      page,
      contacts: [],
      done: true,
      errorCode:
        error?.message === "CONTACTS_STALLED"
          ? "stalled"
          : error?.message === "CONTACTS_LIMIT"
            ? "limited"
            : "request_failed",
    });
  }
}
