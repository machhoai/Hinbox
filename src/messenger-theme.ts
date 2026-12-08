import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useEffectEvent, useMemo, useState, type CSSProperties } from "react";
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
  generation?: number;
  value: Theme;
  quickEmoji?: string;
  quickImage?: string;
};
type ThemeStyle = CSSProperties & {
  "--messenger-tint-light"?: string;
};
export type ConversationWallpaper = { image?: string; gradient?: string; custom?: boolean };

const refreshRetryMs = 10_000;
const maxRefreshAttempts = 5;

function layer(value: Variant | null, fallbackImage?: string | null): ConversationWallpaper | undefined {
  if (!value) return undefined;
  const image = value.image ?? fallbackImage ?? undefined;
  if (!value.colors.length && !image) return undefined;
  const stops =
    value.colors.length === 1
      ? [value.colors[0], value.colors[0]]
      : value.colors;
  return { image, gradient: stops.length ? `linear-gradient(150deg, ${stops.join(", ")})` : undefined };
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
  const [cache, setCache] = useState(() => new Map<string, LoadedTheme>());
  const cachedFor = useEffectEvent((id: string) => cache.get(id));
  useEffect(() => {
    if (!conversationId || !isTauri()) return;
    const cached = cachedFor(conversationId);
    let disposed = false;
    let generation: number | undefined;
    let wasPending = false;
    let attempts = 0;
    let retryAt = 0;
    const read = async (cachedOnly: boolean, revision: number | undefined, keepMissing: boolean) => {
      const value = responseSchema.parse(
        await invoke("read_messenger_theme", {
          version: 1,
          conversationId,
          cachedOnly,
        }),
      );
      if (!disposed && (value !== null || !keepMissing)) {
        const quickEmoji =
          value?.quickEmoji && findEmoji(value.quickEmoji)
            ? value.quickEmoji
            : undefined;
        setCache((entries) => {
          const next = new Map(entries);
          next.delete(conversationId);
          next.set(conversationId, { generation: revision, value, quickEmoji, quickImage: quickEmoji ? value?.quickImage ?? undefined : undefined });
          const oldest = next.keys().next().value;
          if (next.size > 8 && oldest !== undefined) next.delete(oldest);
          return next;
        });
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
      const becameFresh = wasPending && !needsRefresh;
      if (previous === undefined && cached?.generation !== next)
        await read(true, needsRefresh ? undefined : next, needsRefresh);
      else if (previous === undefined && cached) {
        setCache((entries) => {
          const recent = new Map(entries);
          recent.delete(conversationId);
          recent.set(conversationId, cached);
          return recent;
        });
      }
      if (disposed) return;
      wasPending = needsRefresh;
      if (next !== previous) {
        generation = next;
        attempts = 0;
        retryAt = 0;
      }
      if (!needsRefresh) {
        if (previous !== undefined && (becameFresh || next !== previous))
          await read(true, next, false);
        return;
      }
      if (attempts >= maxRefreshAttempts) return;
      if (Date.now() < retryAt) return true;
      attempts += 1;
      try {
        await read(false, undefined, false);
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
    };
  }, [conversationId]);

  const active = conversationId ? cache.get(conversationId) : undefined;
  return useMemo(() => {
    const light = layer(
      active?.value?.light ?? null,
      active?.value?.dark?.image,
    );
    const dark = layer(
      active?.value?.dark ?? null,
      active?.value?.light?.image,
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
    if (!active) return undefined;
    if (!style && !active.quickEmoji) return null;
    return {
      style,
      wallpaper: { light: light ?? dark, dark: dark ?? light },
      quickEmoji: active?.quickEmoji,
      quickImage: active?.quickImage,
    };
  }, [active]);
}
