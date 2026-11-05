// Keep calendar boundaries consistent across the timeline and bubble grouping.
const timeZone = "Asia/Ho_Chi_Minh";
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const date = new Intl.DateTimeFormat("vi-VN", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function messageDay(time: number): string {
  return calendar.format(time);
}
export function messageDateLabel(time: number, now = Date.now()): string {
  const day = messageDay(time);
  if (day === messageDay(now)) return "Hôm nay";
  if (day === messageDay(now - 86_400_000)) return "Hôm qua";
  return date.format(time);
}
