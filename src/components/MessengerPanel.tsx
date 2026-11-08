import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { api, errorText } from "../api";
import type { Connection } from "../contracts";
import messengerLogo from "../assets/platforms/messenger.svg";
import {
  PlatformCard,
  connectionButton,
  secondaryButton,
} from "./PlatformCard";

export function MessengerPanel({
  onChange,
  onError,
  connection,
}: {
  connection: Connection | null;
  onChange: (value: Connection) => void;
  onError: (error: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const [restored, setRestored] = useState(false);
  const phase = connection?.phase ?? "idle";
  const connected = phase === "connected";
  const active = ["connecting", "connected"].includes(phase);
  const restoreState = connection?.historyRestoreState ?? "idle";
  async function run(action: () => Promise<Connection | void>) {
    setBusy(true);
    try {
      const value = await action();
      if (value) onChange(value);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <PlatformCard
      name="Messenger"
      logo={messengerLogo}
      account={connected ? connection?.displayName : null}
      connected={connected}
      status={
        connected
          ? "Đã kết nối"
          : phase === "connecting"
            ? connection?.hasSession
              ? "Đang kết nối lại…"
              : "Hoàn tất đăng nhập trong trình duyệt mặc định vừa mở"
            : phase === "error"
              ? connection?.errorCode === "browser_unavailable"
                ? "Không mở được trình duyệt mặc định. Kiểm tra trình duyệt trong cài đặt Windows rồi đăng nhập lại."
                : "Kết nối chưa thành công. App sẽ tự thử lại nếu còn phiên đăng nhập."
              : phase === "auth_required"
                ? "Vui lòng đăng nhập Messenger để kết nối"
                : "Chưa kết nối"
      }
    >
      {connected ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || !/^\d{6}$/.test(pin)) return;
            const value = pin;
            setPin("");
            void run(async () => {
              await api.restoreMessengerHistory(value);
              setRestored(true);
            });
          }}
          className="mb-4 space-y-3"
        >
          <label className="flex flex-col gap-2 text-sm font-semibold">
            Mã PIN Messenger
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              required
              value={pin}
              disabled={busy}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Nhập mã PIN 6 chữ số"
              className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--control-border)] bg-[var(--surface)] px-3 py-2 font-normal"
            />
          </label>
          <button
            disabled={
              busy || restoreState === "loading" || !/^\d{6}$/.test(pin)
            }
            className={`${secondaryButton} w-full`}
          >
            {busy || restoreState === "loading"
              ? "Đang khôi phục…"
              : "Khôi phục tin nhắn"}
          </button>
          {restored || restoreState !== "idle" ? (
            <p role="status" className="text-xs text-[var(--ink-muted)]">
              {restoreState === "ready"
                ? "Đã khôi phục khóa lịch sử. Tin nhắn đang được tải theo dữ liệu Messenger cung cấp."
                : restoreState === "failed"
                  ? "Chưa khôi phục được lịch sử. Kiểm tra PIN và kết nối; ứng dụng không tự thử lại PIN."
                  : restoreState === "unconfirmed"
                    ? "Messenger chưa xác nhận thiết bị khôi phục. Chưa thể xác nhận lịch sử đã sẵn sàng."
                    : "Đã gửi yêu cầu khôi phục. Đang chờ Messenger xác nhận."}
            </p>
          ) : null}
        </form>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          disabled={busy || !isTauri()}
          onClick={() =>
            void run(() =>
              active ? api.disconnectMessenger() : api.connectMessenger(),
            )
          }
          className={`${active ? secondaryButton : connectionButton} flex-1`}
        >
          {busy
            ? "Đang xử lý…"
            : active
              ? connected
                ? "Ngắt kết nối"
                : "Hủy đăng nhập"
              : !connection?.hasSession || phase === "auth_required"
                ? "Đăng nhập"
                : "Kết nối lại"}
        </button>
        {connection?.hasSession ? (
          <button
            disabled={busy || !isTauri()}
            onClick={() => void run(() => api.disconnectMessenger(true))}
            className="min-h-11 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--danger)] hover:bg-[var(--danger-surface)]"
          >
            Đăng xuất
          </button>
        ) : null}
      </div>
      {!isTauri() ? (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Kết nối trong ứng dụng desktop.
        </p>
      ) : null}
    </PlatformCard>
  );
}
