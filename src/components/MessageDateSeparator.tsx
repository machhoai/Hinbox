import { messageDateLabel, messageDay } from "../message-dates";

export function MessageDateSeparator({ time }: { time: number }) {
    const label = messageDateLabel(time);
    return (
        <div
            role="separator"
            aria-label={label}
            className="my-4 flex items-center gap-3"
        >
            <time
                dateTime={messageDay(time)}
                title={new Date(time).toLocaleDateString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                })}
                className="shrink-0 mx-auto rounded-full bg-[var(--selected)] px-3 py-1 text-[11px] font-medium text-[var(--ink-muted)]"
            >
                {label}
            </time>
        </div>
    );
}
