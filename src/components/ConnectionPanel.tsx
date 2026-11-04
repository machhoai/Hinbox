import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { api, errorText } from "../api";
import type { Connection } from "../contracts";
const labels = {
  idle: "Chưa kết nối",
  connecting: "Đang kết nối…",
  qr: "Quét QR bằng Zalo trên điện thoại",
  scanned: "Xác nhận đăng nhập trên điện thoại",
  connected: "Đã kết nối",
  disconnected: "Đã ngắt kết nối",
  expired: "Mã QR đã hết hạn",
  declined: "Đăng nhập đã bị từ chối",
  error: "Kết nối không thành công",
};
export function ConnectionPanel({
  connection,
  onChange,
  onError,
  cachedConversations = 0,
}: {
  connection: Connection | null;
  cachedConversations?: number;
  onChange: (value: Connection) => void;
  onError: (error: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const phase = connection?.phase ?? "idle";
  const active = ["connecting", "qr", "scanned", "connected"].includes(phase);
  async function run(action: () => Promise<Connection>) {
    setBusy(true);
    try {
      onChange(await action());
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Kết nối tài khoản"
      className="my-6 rounded-2xl bg-[var(--brand-soft)] p-5"
    >
      <h2 className="text-base font-semibold">Tài khoản · G2</h2>
      <p className="mt-2 text-xs leading-6 text-[var(--ink-muted)]">
        Đăng nhập Zalo để nhận và gửi tin nhắn văn bản trong hộp thư. Kết nối
        Messenger ở mục bên dưới.
      </p>
      <div className="mt-4 rounded-xl bg-[var(--surface-raised)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold">
              Zalo
              {connection?.displayName ? ` · ${connection.displayName}` : ""}
            </h3>
            <p role="status" className="mt-1 text-xs text-[var(--ink-muted)]">
              {labels[phase]}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {active ? (
              <button
                disabled={busy}
                onClick={() => void run(() => api.disconnectZalo())}
                className="rounded-[10px] bg-[var(--selected)] px-4 py-2 text-xs font-semibold"
              >
                {phase === "connected" ? "Ngắt kết nối" : "Hủy đăng nhập"}
              </button>
            ) : (
              <button
                disabled={busy || !isTauri()}
                onClick={() => void run(() => api.connectZalo())}
                className="rounded-[10px] bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-[var(--on-brand)]"
              >
                {busy
                  ? "Đang mở…"
                  : connection?.hasSession
                    ? "Kết nối lại Zalo"
                    : "Đăng nhập Zalo bằng QR"}
              </button>
            )}
            {connection?.hasSession ? (
              <button
                disabled={busy}
                onClick={() => void run(() => api.disconnectZalo(true))}
                className="rounded-[10px] px-3 py-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--selected)]"
              >
                Xóa phiên trên máy
              </button>
            ) : null}
          </div>
        </div>
        {connection?.qr ? (
          <div className="mt-4 flex flex-col items-center gap-3">
            <img
              src={connection.qr}
              width={240}
              height={240}
              alt="Mã QR đăng nhập Zalo"
              className="size-60 rounded-xl bg-white p-3"
            />
            <p className="max-w-sm text-center text-xs leading-6 text-[var(--ink-muted)]">
              Tự quét và xác nhận trên điện thoại. Không gửi ảnh QR, mật khẩu
              hoặc cookie vào chat.
            </p>
          </div>
        ) : null}
        {phase === "connected" ? (
          <p className="mt-3 text-xs text-[var(--ink-muted)]">
            Đã lưu {connection?.received ?? 0} tin mới trong phiên kết nối này.
            Trở về Tin nhắn để xem inbox.
          </p>
        ) : null}
      </div>
      {phase === "connected" ? (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Hộp thư trên máy hiện có {cachedConversations} hội thoại Zalo thật. Bộ
          đếm phía trên chỉ tính tin mới lưu trong lần kết nối này.
        </p>
      ) : null}
      {phase === "connected" ? (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          {
            {
              idle: "Chưa xác nhận nạp lịch sử.",
              waiting: "Socket đã mở, đang chờ khóa giải mã để nạp lịch sử.",
              loading: "Đang nạp lịch sử cá nhân và nhóm…",
              ready:
                "Đã nhận phản hồi lịch sử ban đầu; đây chưa phải toàn bộ lịch sử.",
              empty:
                "Zalo đã trả lời yêu cầu nhưng không trả về tin cũ trong lượt này. Điều này không có nghĩa tài khoản không có lịch sử.",
              partial:
                "Lượt lấy tin cũ bị giới hạn hoặc một phần yêu cầu chưa phản hồi. Chưa đồng bộ đầy đủ lịch sử; tin mới vẫn tiếp tục được nhận.",
            }[connection?.historyState ?? "idle"]
          }
        </p>
      ) : null}
      <p className="mt-3 text-[11px] leading-5 text-[var(--ink-muted)]">
        App chỉ lấy phần tin cũ Zalo trả qua kết nối hiện tại, chưa có đồng bộ
        toàn bộ lịch sử từ điện thoại hoặc bản sao lưu cloud. Tin đã nhận được
        lưu trên máy này; chạy app trên máy khác không tự chuyển kho tin cục bộ.
      </p>
      <p className="mt-3 text-[11px] leading-5 text-[var(--ink-muted)]">
        {!isTauri() ? "Mở bản desktop bằng pnpm desktop để đăng nhập. " : ""}
        Connector Zalo không chính thức; có thể xung đột với phiên Zalo Web đang
        mở. Phiên được lưu DPAPI riêng của app; không nhập phiên G0. Ngắt kết
        nối giữ phiên và dữ liệu trên máy; xóa phiên không xóa lịch sử đã tải.
      </p>
    </section>
  );
}
