import { setTimeout as delay } from "node:timers/promises";
import {
  normalizeReceivedRequests,
  normalizeSentRequests,
  normalizeZaloProfile,
} from "./contact-contract.mjs";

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
  const rateLimited = (error) =>
    error?.name === "ZcaApiError" &&
    error.message === "Request failed with status code 429";
  const readPage = () =>
    bounded(
      api.getAllFriends(pageSize, page),
      signal,
      options.timeout ?? 20000,
    );
  try {
    if (!api || signal.aborted) throw new Error("CONTACTS_INTERRUPTED");
    for (; page <= (options.maxPages ?? 500); page++) {
      if (signal.aborted) throw new Error("CONTACTS_INTERRUPTED");
      let rows;
      try {
        rows = await readPage();
      } catch (error) {
        if (!rateLimited(error) || signal.aborted) throw error;
        await delay(options.rateLimitDelay ?? 12000, undefined, { signal });
        rows = await readPage();
      }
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
          : error?.message === "CONTACTS_LIMIT" || rateLimited(error)
            ? "limited"
            : "request_failed",
    });
  }
}

export async function readZaloFriendRequests(api, direction, signal) {
  try {
    if (!api || signal.aborted) return null;
    const incoming = direction === "incoming";
    const payload = await bounded(
      incoming ? api.getFriendRecommendations() : api.getSentFriendRequest(),
      signal,
      20000,
    );
    const { requests } = incoming
      ? normalizeReceivedRequests(payload)
      : normalizeSentRequests(payload);
    if (requests.length > 5000) return null;
    const rows = requests.map(
      ({ sourceId, displayName, profileName, message, sourceTime }) => {
        if (
          Buffer.byteLength(displayName) > 4096 ||
          Buffer.byteLength(profileName) > 4096 ||
          Buffer.byteLength(message) > 16384
        )
          throw new Error("FRIEND_REQUESTS_INVALID");
        return { sourceId, displayName, profileName, message, sourceTime };
      },
    );
    return Buffer.byteLength(JSON.stringify(rows)) <= 4 * 1024 * 1024
      ? rows
      : null;
  } catch {
    // Provider errors, including sent-list 112, leave the cached list intact.
    return null;
  }
}
