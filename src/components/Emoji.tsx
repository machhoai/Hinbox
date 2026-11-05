import { Fragment } from "react";
import emojiRegex from "emoji-regex";
import sheet from "emoji-datasource-apple/img/apple/sheets-256/64.png";
import { findEmoji } from "../emoji";

export function Emoji({ value }: { value: string }) {
  const emoji = findEmoji(value);
  if (!emoji) return <span>{value}</span>;
  return (
    <span
      role="img"
      aria-label={value}
      className="inline-block h-[1em] w-[1em] shrink-0 align-[-0.125em]"
      style={{
        backgroundImage: `url(${sheet})`,
        backgroundSize: "63.9375em 63.9375em",
        backgroundPosition: `-${(emoji.x * 66 + 1) / 64}em -${(emoji.y * 66 + 1) / 64}em`,
      }}
    >
      <span className="sr-only">{emoji.value}</span>
    </span>
  );
}

export function EmojiText({ text }: { text: string }) {
  const parts = [];
  let offset = 0;
  for (const match of text.matchAll(emojiRegex())) {
    if (match.index > offset) parts.push(text.slice(offset, match.index));
    parts.push(<Emoji key={match.index} value={match[0]} />);
    offset = match.index + match[0].length;
  }
  if (!parts.length) return text;
  return (
    <Fragment>
      {parts}
      {text.slice(offset)}
    </Fragment>
  );
}
