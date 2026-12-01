import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { z } from "zod";
import { watchDatabase } from "./database-updates";
import { findEmoji } from "./emoji";

const color = z.string().regex(/^#[0-9a-f]{8}$/i);
const dataImage = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+=*$/i;
const variant = z.object({
  colors: z.array(color).max(12),
  bubbleColors: z.array(color).max(12).nullish(),
  accent: color.nullish(),
  textColors: z
    .object({ outgoing: color.nullish(), incoming: color.nullish() })
    .nullish(),
  surfaces: z
    .object({
      incoming: z.array(color).max(12),
      composer: color.nullish(),
      input: color.nullish(),
    })
    .nullish(),
  image: z.string().max(3_333_400).regex(dataImage).nullish(),
});
const responseSchema = z
  .object({
    light: variant.nullable(),
    dark: variant.nullable(),
    quickEmoji: z.string().max(64).nullish(),
    quickImage: z.string().max(43_000).regex(dataImage).nullish(),
  })
  .nullable();
type Theme = z.infer<typeof responseSchema>;
type Variant = z.infer<typeof variant>;
type LoadedTheme = {
  id: string;
  value: Theme;
  light?: string;
  dark?: string;
  quickEmoji?: string;
  quickImage?: string;
};
type ThemeStyle = CSSProperties & {
  "--messenger-background-light"?: string;
  "--messenger-tint-light"?: string;
};

const refreshRetryMs = 10_000;
const maxRefreshAttempts = 5;

function localImage(image?: string | null) {
  if (!image) return undefined;
  const comma = image.indexOf(",");
  const contentType = image.slice(5, image.indexOf(";"));
  const bytes = Uint8Array.from(atob(image.slice(comma + 1)), (char) =>
    char.charCodeAt(0),
  );
  return URL.createObjectURL(new Blob([bytes], { type: contentType }));
}

function layer(value: Variant | null, image?: string | null) {
  if (!value) return undefined;
  if (!value.colors.length && !image) return undefined;
  const stops =
    value.colors.length === 1
      ? [value.colors[0], value.colors[0]]
      : value.colors;
  return [
    image ? `url("${image}")` : null,
    stops.length ? `linear-gradient(150deg, ${stops.join(", ")})` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function luminance(color: string) {
  const channels = [1, 3, 5].map((index) => {
    const value = Number.parseInt(color.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function lightestColor(colors: string[]) {
  let bestColor: string | undefined;
  let bestLevel = -1;
  for (const color of colors) {
    const level = luminance(color);
    if (level > bestLevel) {
      bestColor = color;
      bestLevel = level;
    }
  }
  return bestColor;
}

function palette(value: Variant | null | undefined) {
  const colors = value?.bubbleColors?.map((stop) => stop.slice(0, 7)) ?? [];
  const accent = value?.accent?.slice(0, 7) ?? colors[0];
  if (!accent) return undefined;
  // Keep the provider's lightest bubble color by comparing perceived luminance.
  const bubble = lightestColor(colors) ?? accent;
  return { bubble, tint: colors[0] ?? accent };
}

export function useMessengerTheme(conversationId: string | null) {
  const [current, setCurrent] = useState<LoadedTheme | null>(null);
  useEffect(() => {
    if (!conversationId || !isTauri()) return;
    let disposed = false;
    let generation: number | undefined;
    let attempts = 0;
    let retryAt = 0;
    let images = new Map<string, string>();
    const read = async (cachedOnly: boolean) => {
      const value = responseSchema.parse(
        await invoke("read_messenger_theme", {
          version: 1,
          conversationId,
          cachedOnly,
        }),
      );
      if (!disposed && (!cachedOnly || value !== null)) {
        const next = new Map<string, string>();
        const imageURL = (image?: string | null) => {
          if (!image) return undefined;
          const url = next.get(image) ?? images.get(image) ?? localImage(image);
          if (url) next.set(image, url);
          return url;
        };
        const quickEmoji =
          value?.quickEmoji && findEmoji(value.quickEmoji)
            ? value.quickEmoji
            : undefined;
        setCurrent({
          id: conversationId,
          value,
          light: imageURL(value?.light?.image),
          dark: imageURL(value?.dark?.image),
          quickEmoji,
          quickImage: quickEmoji ? imageURL(value?.quickImage) : undefined,
        });
        images.forEach((url, image) => {
          if (!next.has(image)) URL.revokeObjectURL(url);
        });
        images = next;
      }
    };
    const stop = watchDatabase(async () => {
      const [next, needsRefresh] = await invoke<[number, boolean]>(
        "messenger_theme_generation",
        {
          version: 1,
          conversationId,
        },
      );
      if (disposed) return;
      const previous = generation;
      if (previous === undefined) await read(true);
      if (disposed) return;
      if (next !== previous) {
        generation = next;
        attempts = 0;
        retryAt = 0;
      }
      if (!needsRefresh && (previous === undefined || next === previous))
        return;
      if (attempts >= maxRefreshAttempts) return;
      if (Date.now() < retryAt) return true;
      attempts += 1;
      try {
        await read(false);
      } finally {
        retryAt =
          Date.now() + refreshRetryMs * Math.min(2 ** (attempts - 1), 4);
      }
      // The native reader can return cached data while the source is unavailable.
      // Recheck whether this generation was resolved even if no database write occurred.
      return true;
    });
    return () => {
      disposed = true;
      stop();
      images.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [conversationId]);

  const active = current?.id === conversationId ? current : null;
  return useMemo(() => {
    const light = layer(
      active?.value?.light ?? null,
      active?.light ?? active?.dark,
    );
    const dark = layer(
      active?.value?.dark ?? null,
      active?.dark ?? active?.light,
    );
    const lightVariant = palette(active?.value?.light);
    const darkVariant = palette(active?.value?.dark);
    const lightPalette = lightVariant ?? darkVariant;
    const darkPalette = darkVariant ?? lightVariant;
    const lightText = active?.value?.light?.textColors;
    const darkText = active?.value?.dark?.textColors;
    const lightSurfaces = active?.value?.light?.surfaces;
    const darkSurfaces = active?.value?.dark?.surfaces;
    const style = (
      light ||
      dark ||
      lightPalette ||
      darkPalette ||
      lightText ||
      darkText ||
      lightSurfaces ||
      darkSurfaces
        ? {
            "--messenger-background-light": light ?? dark,
            "--messenger-background-dark": dark ?? light,
            "--messenger-bubble-light": lightPalette?.bubble,
            "--messenger-bubble-dark": darkPalette?.bubble,
            "--messenger-tint-light": lightPalette?.tint,
            "--messenger-tint-dark": darkPalette?.tint,
            "--messenger-outgoing-text-light": lightText?.outgoing,
            "--messenger-outgoing-text-dark": darkText?.outgoing,
            "--messenger-incoming-text-light": lightText?.incoming,
            "--messenger-incoming-text-dark": darkText?.incoming,
            "--messenger-incoming-bubble-light": lightestColor(
              lightSurfaces?.incoming ?? [],
            ),
            "--messenger-incoming-bubble-dark": lightestColor(
              darkSurfaces?.incoming ?? [],
            ),
            "--messenger-composer-light": lightSurfaces?.composer,
            "--messenger-composer-dark": darkSurfaces?.composer,
            "--messenger-composer-input-light": lightSurfaces?.input,
            "--messenger-composer-input-dark": darkSurfaces?.input,
          }
        : undefined
    ) as ThemeStyle | undefined;
    if (!style && !active?.quickEmoji) return undefined;
    return {
      style,
      quickEmoji: active?.quickEmoji,
      quickImage: active?.quickImage,
    };
  }, [active]);
}
