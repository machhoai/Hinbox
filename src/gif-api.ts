import { z } from "zod";
import { richApi, type StagedFile } from "./rich-api";

const keyStorage = "unified-inbox.giphy-key";
export const MAX_GIF_BYTES = 20 * 1024 * 1024;
export function readGiphyKey(): string {
  try {
    return localStorage.getItem(keyStorage) ?? "";
  } catch {
    return "";
  }
}
export function saveGiphyKey(key: string) {
  if (key.trim()) localStorage.setItem(keyStorage, key.trim());
  else localStorage.removeItem(keyStorage);
}
const rendition = z.object({
  url: z.string(),
  width: z.string().optional(),
  height: z.string().optional(),
  size: z.string().optional(),
});
const responseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      url: z.string(),
      username: z.string().optional(),
      source_tld: z.string().optional(),
      user: z.object({ display_name: z.string().optional() }).optional(),
      images: z.object({
        original: rendition,
        fixed_width_small: rendition.optional(),
        downsized: rendition.optional(),
        downsized_medium: rendition.optional(),
      }),
      analytics: z
        .object({
          onload: z.object({ url: z.string() }).optional(),
          onclick: z.object({ url: z.string() }).optional(),
          onsent: z.object({ url: z.string() }).optional(),
        })
        .optional(),
    }),
  ),
  pagination: z.object({
    total_count: z.number(),
    count: z.number(),
    offset: z.number(),
  }),
});
export type Gif = {
  id: string;
  title: string;
  pageUrl: string;
  previewUrl: string;
  url: string;
  width: number;
  height: number;
  creator?: string;
  analytics?: {
    onload?: { url: string };
    onclick?: { url: string };
    onsent?: { url: string };
  };
};
function mediaUrl(value: string): string {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !/^(?:media\d*|i)\.giphy\.com$/i.test(url.hostname) ||
    url.username ||
    url.password ||
    url.port
  )
    throw Error("Địa chỉ GIF không hợp lệ.");
  return url.href;
}
export async function searchGifs(
  key: string,
  query: string,
  offset: number,
  signal: AbortSignal,
) {
  const url = new URL(
    `https://api.giphy.com/v1/gifs/${query.trim() ? "search" : "trending"}`,
  );
  url.search = new URLSearchParams({
    api_key: key.trim(),
    limit: "24",
    offset: String(offset),
    rating: "pg-13",
    ...(query.trim() ? { q: query.trim(), lang: "vi" } : {}),
  }).toString();
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    credentials: "omit",
  });
  if ([401, 403].includes(response.status))
    throw Error(
      "API key GIPHY không hợp lệ hoặc chưa được cấp quyền. Kiểm tra kết nối.",
    );
  if (response.status === 429)
    throw Error("GIPHY đã đạt giới hạn truy cập. Vui lòng thử lại sau.");
  if (!response.ok)
    throw Error("Không tải được GIF. Kiểm tra mạng rồi thử lại.");
  const result = responseSchema.parse(await response.json());
  const gifs: Gif[] = result.data.map((gif) => {
    const image =
      gif.images.downsized ??
      gif.images.downsized_medium ??
      gif.images.original;
    return {
      id: gif.id,
      title: gif.title || "GIF",
      pageUrl: gif.url,
      previewUrl: mediaUrl((gif.images.fixed_width_small ?? image).url),
      url: mediaUrl(image.url),
      width: Number(image.width) || 200,
      height: Number(image.height) || 200,
      creator:
        gif.user?.display_name || gif.username || gif.source_tld || undefined,
      analytics: gif.analytics,
    };
  });
  const nextOffset = result.pagination.offset + result.pagination.count;
  return {
    gifs,
    nextOffset,
    hasMore:
      nextOffset < result.pagination.total_count && result.pagination.count > 0,
  };
}
export function trackGif(gif: Gif, event: "onload" | "onclick" | "onsent") {
  const value = gif.analytics?.[event]?.url;
  if (!value) return;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !["giphy-analytics.giphy.com", "pingback.giphy.com"].includes(
        url.hostname,
      )
    )
      return;
    void fetch(url, {
      mode: "no-cors",
      credentials: "omit",
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* Analytics must not interrupt browsing or sending. */
  }
}
export async function stageGif(
  gif: Gif,
  signal: AbortSignal,
): Promise<StagedFile> {
  const response = await fetch(mediaUrl(gif.url), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    credentials: "omit",
    redirect: "error",
  });
  if (
    !response.ok ||
    Number(response.headers.get("content-length")) > MAX_GIF_BYTES
  )
    throw Error("Không tải được GIF hoặc GIF vượt quá 20 MB.");
  const reader = response.body?.getReader();
  if (!reader) throw Error("Không đọc được GIF.");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_GIF_BYTES) throw Error("GIF vượt quá 20 MB.");
      chunks.push(new Uint8Array(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const blob = new Blob(chunks, { type: "image/gif" });
  const header = new TextDecoder().decode(await blob.slice(0, 6).arrayBuffer());
  if (!["GIF87a", "GIF89a"].includes(header))
    throw Error("Tệp tải về không phải GIF.");
  signal.throwIfAborted();
  const file = await richApi.stage(blob);
  signal.throwIfAborted();
  return { ...file, width: gif.width, height: gif.height };
}
