import { api } from "./api";
import type { Message } from "./contracts";

export async function olderHistoryPage(
  conversationId: string,
  oldest: Message | undefined,
  remote: boolean,
  signal: AbortSignal,
): Promise<{ rows: Message[]; notice: string }> {
  signal.throwIfAborted();
  const local = oldest ? await api.messagePage(conversationId, oldest.id) : [];
  signal.throwIfAborted();
  if (local.length) return { rows: local, notice: "" };
  if (!remote)
    return { rows: [], notice: "Đã hiển thị phần lịch sử có trên máy." };
  const before = oldest?.sourceTime ?? 0;
  await api.fetchMessengerHistory(conversationId, before);
  let loadingSeen = false;
  // The native command only enqueues the request. Wait for durable pages,
  // rather than mistaking dispatch acceptance for a completed history fetch.
  for (let i = 0; i < 60; i++) {
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", abort);
        resolve();
      }, 750);
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    });
    const rows = oldest
      ? await api.messagePage(conversationId, oldest.id)
      : await api.messages(conversationId);
    signal.throwIfAborted();
    if (rows.length) return { rows, notice: "" };
    const connection = await api.messengerConnection();
    signal.throwIfAborted();
    if (connection.phase !== "connected")
      return {
        rows: [],
        notice: "Messenger đã ngắt kết nối. Kết nối lại để tải tiếp lịch sử.",
      };
    loadingSeen ||= connection.historyState === "loading";
    if (connection.historyState !== "loading" && (loadingSeen || i >= 1)) {
      return {
        rows: [],
        notice:
          connection.historyState === "ready"
            ? "Messenger chưa trả thêm tin cũ trong lượt này."
            : "Chưa lấy được trang tin cũ. Nếu là hội thoại mã hóa, khôi phục lịch sử bằng PIN trong Tài khoản rồi cuộn lên để thử lại.",
      };
    }
  }
  return {
    rows: [],
    notice:
      "Lấy lịch sử đang chậm. Cuộn lên đầu để thử lại sau; có thể cần khôi phục PIN trong Tài khoản.",
  };
}
