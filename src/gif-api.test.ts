import { Blob as NodeBlob } from "node:buffer";
import { afterEach, expect, it, vi } from "vitest";
import { MAX_GIF_BYTES, searchGifs, stageGif, type Gif } from "./gif-api";

const stage = vi.hoisted(() =>
  vi
    .fn()
    .mockResolvedValue({
      id: "file-id",
      name: "GIPHY.gif",
      mime: "image/gif",
      kind: "image",
      size: 43,
    }),
);
vi.mock("./rich-api", () => ({ richApi: { stage } }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const gif: Gif = {
  id: "gif",
  title: "A GIF",
  pageUrl: "https://giphy.com/gifs/gif",
  url: "https://media.giphy.com/media/gif/giphy.gif",
  previewUrl: "https://media.giphy.com/media/gif/100.gif",
  width: 100,
  height: 80,
};

it("uses GIPHY trending/search with paging and preserves provider result order", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "gif",
              title: "A GIF",
              url: gif.pageUrl,
              images: {
                original: { url: gif.url, width: "100", height: "80" },
              },
            },
          ],
          pagination: { offset: 24, count: 1, total_count: 26 },
        }),
      ),
    );
  vi.stubGlobal("fetch", fetch);
  const result = await searchGifs(
    "test-key",
    "mèo",
    24,
    new AbortController().signal,
  );
  const url = new URL(fetch.mock.calls[0][0]);
  expect(url.pathname).toBe("/v1/gifs/search");
  expect(url.searchParams.get("q")).toBe("mèo");
  expect(url.searchParams.get("offset")).toBe("24");
  expect(result.gifs[0].id).toBe("gif");
  expect(result.nextOffset).toBe(25);
  expect(result.hasMore).toBe(true);
});
it.each([
  [403, "API key"],
  [429, "giới hạn"],
])(
  "reports GIPHY errors without leaking credentials (%s)",
  async (status, text) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response(null, { status: status as number })),
    );
    await expect(
      searchGifs("private-key", "", 0, new AbortController().signal),
    ).rejects.toThrow(text as string);
  },
);
it("stages the original GIF bytes and metadata instead of a still frame", async () => {
  vi.stubGlobal("Blob", NodeBlob);
  const bytes = Uint8Array.from(
    atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),
    (c) => c.charCodeAt(0),
  );
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(bytes)));
  const result = await stageGif(gif, new AbortController().signal);
  expect(result).toMatchObject({ width: 100, height: 80, mime: "image/gif" });
  const blob = stage.mock.calls[0][0] as NodeBlob;
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
});
it("rejects oversized, foreign and non-GIF downloads before staging", async () => {
  vi.stubGlobal("Blob", NodeBlob);
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, {
        headers: { "content-length": String(MAX_GIF_BYTES + 1) },
      }),
    )
    .mockResolvedValueOnce(new Response("<html>not a GIF</html>"));
  vi.stubGlobal("fetch", fetch);
  await expect(stageGif(gif, new AbortController().signal)).rejects.toThrow(
    "20 MB",
  );
  await expect(stageGif(gif, new AbortController().signal)).rejects.toThrow(
    "không phải GIF",
  );
  await expect(
    stageGif(
      { ...gif, url: "https://evil.example/private" },
      new AbortController().signal,
    ),
  ).rejects.toThrow("không hợp lệ");
  expect(stage).not.toHaveBeenCalled();
});
