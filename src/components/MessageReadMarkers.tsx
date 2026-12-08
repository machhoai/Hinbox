import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { useAvatar } from "../avatar";
import type { MessengerReadMarker } from "../contracts";
import { mediaURL } from "../rich-api";

const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "long" });
const time = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function ReadAvatar({
  conversationId,
  reader,
}: {
  conversationId: string;
  reader: MessengerReadMarker;
}) {
  const { ref: avatarRef, fileId, onError } = useAvatar(
    conversationId,
    reader.authorMessageId ?? undefined,
    reader.readerKey,
    true,
    undefined,
    undefined,
    reader.authorMessageId ? undefined : reader.readerKey,
  );
  const label = `${reader.name} ${reader.sentAt ? "đã gửi tin nhắn" : "đã xem"}`;
  const timestamp = reader.sentAt ?? reader.readAt;
  const detail = timestamp
    ? `${label} lúc ${weekday.format(timestamp)} ${time.format(timestamp)}`
    : label;
  return (
    <Tooltip delay={230} closeDelay={80} toggleable>
      <TooltipTrigger
        aria-label={label}
        className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--brand)]"
      >
        <span
          ref={avatarRef}
          aria-hidden="true"
          className="relative grid size-4 place-items-center overflow-hidden rounded-full bg-[var(--messenger-surface)] text-[9px] font-bold leading-none text-[var(--messenger-ink)]"
        >
          {fileId ? (
            <img
              src={mediaURL(fileId)}
              alt=""
              decoding="async"
              onError={onError}
              className="size-full object-cover"
            />
          ) : (
            Array.from(reader.name.trim())[0]?.toLocaleUpperCase("vi-VN")
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        sideOffset={4}
        className="z-50 max-w-[min(15rem,calc(100vw-1rem))] rounded-md border border-[var(--control-border)] bg-[var(--surface-raised)] px-2 py-1 text-xs text-[var(--ink)] shadow-md wrap-anywhere motion-safe:transition-opacity motion-safe:duration-100 motion-safe:data-[starting-style]:opacity-0 motion-safe:data-[ending-style]:opacity-0"
      >
        {detail}
      </TooltipContent>
    </Tooltip>
  );
}

export function MessageReadMarkers({
  conversationId,
  messageId,
  readers,
  className = "",
}: {
  conversationId: string;
  messageId: string;
  readers: MessengerReadMarker[];
  className?: string;
}) {
  return (
    <div
      data-read-markers-for={messageId}
      className={`mt-0.5 ml-auto flex w-fit max-w-full gap-0.5 overflow-x-auto overscroll-x-contain ${className}`}
    >
      {readers.map((reader) => (
        <ReadAvatar
          key={reader.readerKey}
          conversationId={conversationId}
          reader={reader}
        />
      ))}
    </div>
  );
}
