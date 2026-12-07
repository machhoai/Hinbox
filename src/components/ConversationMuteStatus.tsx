import { useConversationMuted } from "../conversation-mute";
import { NotificationsOff } from "../icons";

const label = "Đã tắt thông báo";

export function ConversationMuteStatus({ expiresAt, size }: { expiresAt?: number; size: number }) {
  const muted = useConversationMuted(expiresAt);
  if (!muted) return null;
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex shrink-0 text-[var(--ink-muted)]">
      <NotificationsOff size={size} />
    </span>
  );
}
