import {
  Check,
  DoubleCheck,
  Eye,
  Clock,
  AlertCircle,
  HelpCircle,
} from "../icons";
export function MessageStatus({
  state,
  group = false,
}: {
  state: string;
  group?: boolean;
}) {
  const labels: Record<string, string> = {
    queued: "Đang chờ gửi",
    sending: "Đang gửi",
    accepted: "Đã gửi",
    sent: "Đã gửi",
    delivered: group ? "Ít nhất một người đã nhận" : "Đã nhận",
    read: group ? "Ít nhất một người đã đọc" : "Đã đọc",
    failed: "Gửi thất bại",
    unknown: "Chưa xác định kết quả gửi",
  };
  const Icon =
    state === "read"
      ? Eye
      : state === "delivered"
        ? DoubleCheck
        : ["sent", "accepted"].includes(state)
          ? Check
          : state === "failed"
            ? AlertCircle
            : state === "unknown"
              ? HelpCircle
              : Clock;
  return (
    <span
      role="img"
      aria-label={labels[state] ?? labels.unknown}
      title={labels[state] ?? labels.unknown}
      className="inline-flex items-center"
    >
      <Icon aria-hidden="true" size={14} />
    </span>
  );
}
