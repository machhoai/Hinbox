import type { Message } from "./contracts";
export const MESSAGE_GROUP_GAP_MS = 5 * 60 * 1000;
export type BubblePosition = "single" | "first" | "middle" | "last";
export function joinsMessages(
  previous: Message | undefined,
  current: Message | undefined,
  kind: "user" | "group",
  fixtureSender?: (message: Message) => string,
): boolean {
  if (
    !previous ||
    !current ||
    previous.selfSent !== current.selfSent ||
    previous.fixture !== current.fixture
  )
    return false;
  const gap = current.sourceTime - previous.sourceTime;
  if (gap < 0 || gap > MESSAGE_GROUP_GAP_MS) return false;
  const date = (time: number) => {
    const d = new Date(time);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  };
  if (date(previous.sourceTime) !== date(current.sourceTime)) return false;
  if (
    previous.rich?.recalled ||
    current.rich?.recalled ||
    ["system", "unsupported"].includes(previous.contentType) ||
    ["system", "unsupported"].includes(current.contentType)
  )
    return false;
  if (current.selfSent) return true;
  if (previous.senderKey || current.senderKey)
    return !!previous.senderKey && previous.senderKey === current.senderKey;
  if (current.fixture && fixtureSender)
    return fixtureSender(previous) === fixtureSender(current);
  // A one-to-one chat has one peer; unknown identities in groups never merge by display name.
  return kind === "user";
}
export function bubblePosition(
  joinsPrevious: boolean,
  joinsNext: boolean,
): BubblePosition {
  return joinsPrevious
    ? joinsNext
      ? "middle"
      : "last"
    : joinsNext
      ? "first"
      : "single";
}
