import { open } from "node:fs/promises";
export const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
export function mediaURL(value, platform) {
  const u = new URL(value);
  const domains =
    platform === "zalo"
      ? [
          "zadn.vn",
          "zdn.vn",
          "dlfl.vn",
          "zaloapp.com",
          "zalo.me",
          "zaloapp.com.vn",
        ]
      : ["fbcdn.net", "fbsbx.com", "facebook.com", "messenger.com"];
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    (u.port && u.port !== "443") ||
    !domains.some((d) => u.hostname === d || u.hostname.endsWith("." + d))
  )
    throw Error("INVALID_MEDIA_HOST");
  return u.href;
}
export async function fetchMedia(
  url,
  platform,
  fetcher,
  signal,
  maxBytes = MAX_MEDIA_BYTES,
) {
  let next = mediaURL(url, platform);
  const timeout = AbortSignal.timeout(60000);
  signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  for (let i = 0; i < 5; i++) {
    const response = await fetcher(next, { redirect: "manual", signal });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      next = mediaURL(
        new URL(response.headers.get("location"), next).href,
        platform,
      );
      continue;
    }
    if (
      !response.ok ||
      Number(response.headers.get("content-length")) > maxBytes
    ) {
      await response.body?.cancel();
      throw Error("MEDIA_RESPONSE_REJECTED");
    }
    const chunks = [];
    let length = 0;
    for await (const part of response.body) {
      signal.throwIfAborted();
      length += part.length;
      if (length > maxBytes) {
        await response.body.cancel?.().catch(() => {});
        throw Error("MEDIA_TOO_LARGE");
      }
      chunks.push(part);
    }
    if (!length) throw Error("MEDIA_EMPTY");
    return Buffer.concat(chunks);
  }
  throw Error("MEDIA_REDIRECT_LIMIT");
}
export async function writeDownloaded(destination, bytes) {
  if (!bytes.length || bytes.length > MAX_MEDIA_BYTES)
    throw Error("MEDIA_TOO_LARGE");
  const file = await open(destination, "wx");
  try {
    await file.writeFile(bytes);
    await file.sync();
  } finally {
    await file.close();
  }
}
export function sourceID(id) {
  return typeof id === "string" && id.length <= 128 && id.length
    ? id
    : Number.isSafeInteger(id)
      ? String(id)
      : null;
}
