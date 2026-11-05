import data from "emoji-datasource-apple/emoji.json";

type ImageEntry = {
  unified: string;
  non_qualified?: string | null;
  sheet_x: number;
  sheet_y: number;
  has_img_apple: boolean;
};
type SourceEntry = ImageEntry & {
  name: string;
  short_names: string[];
  category: string;
  sort_order: number;
  skin_variations?: Record<string, ImageEntry>;
};
export type AppleEmoji = {
  value: string;
  name: string;
  category: string;
  search: string;
  x: number;
  y: number;
  baseValue: string;
};
const unicode = (value: string) =>
  String.fromCodePoint(...value.split("-").map((part) => parseInt(part, 16)));
const key = (value: string) => value.replace(/[\uFE0E\uFE0F]/gu, "");
const byValue = new Map<string, AppleEmoji>();
export const appleEmojis: AppleEmoji[] = [];
for (const source of [...(data as SourceEntry[])].sort(
  (a, b) => a.sort_order - b.sort_order,
)) {
  for (const image of [
    source,
    ...Object.values(source.skin_variations ?? {}),
  ]) {
    if (!image.has_img_apple) continue;
    const entry: AppleEmoji = {
      value: unicode(image.unified),
      name: source.short_names[0].replaceAll("_", " "),
      category: source.category,
      search:
        `${source.name} ${source.short_names.join(" ")} ${unicode(image.unified)}`.toLowerCase(),
      x: image.sheet_x,
      y: image.sheet_y,
      baseValue: unicode(source.unified),
    };
    appleEmojis.push(entry);
    byValue.set(key(entry.value), entry);
    if (image.non_qualified)
      byValue.set(key(unicode(image.non_qualified)), entry);
  }
}
export function findEmoji(value: string): AppleEmoji | undefined {
  return byValue.get(key(value));
}

export const baseEmojis = appleEmojis.filter(
  (emoji) => emoji.value === emoji.baseValue,
);
const variantsByBase = new Map<string, AppleEmoji[]>();
for (const emoji of appleEmojis) {
  const variants = variantsByBase.get(emoji.baseValue) ?? [];
  variants.push(emoji);
  variantsByBase.set(emoji.baseValue, variants);
}
export function emojiVariants(value: string): AppleEmoji[] {
  const emoji = findEmoji(value);
  return emoji ? (variantsByBase.get(emoji.baseValue) ?? [emoji]) : [];
}
