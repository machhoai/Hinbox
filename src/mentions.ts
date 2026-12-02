import type { Mention } from "./contracts";

export function replaceMentionRange(
  mentions: Mention[],
  start: number,
  end: number,
  length: number,
) {
  const delta = length - (end - start);
  return mentions.flatMap((mention) => {
    if (mention.pos + mention.len <= start) return [mention];
    if (mention.pos >= end) return [{ ...mention, pos: mention.pos + delta }];
    return [];
  });
}

export function shiftMentions(
  previous: string,
  next: string,
  mentions: Mention[],
  caret?: number,
) {
  if (previous === next) return mentions;
  let start = 0;
  while (
    start < Math.min(previous.length, next.length, caret ?? next.length) &&
    previous[start] === next[start]
  )
    start++;
  let end = previous.length;
  let nextEnd = next.length;
  while (
    end > start &&
    nextEnd > Math.max(start, caret ?? start) &&
    previous[end - 1] === next[nextEnd - 1]
  ) {
    end--;
    nextEnd--;
  }
  return replaceMentionRange(mentions, start, end, nextEnd - start);
}
