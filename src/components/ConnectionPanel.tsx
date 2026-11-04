import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { api, errorText } from "../api";
import type { Connection } from "../contracts";
import zaloLogo from "../assets/platforms/zalo.svg";
import {
  PlatformCard,
  connectionButton,
  secondaryButton,
} from "./PlatformCard";

const labels = {
  idle: "Chưa kết nối",
  connecting: "Đang kết nối…",
  qr: "Quét mã QR bằng Zalo trên điện thoại",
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
}: {
  connection: Connection | null;
  onChange: (value: Connection) => void;
  onError: (error: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [syncRequested, setSyncRequested] = useState(false);
  const phase = connection?.phase ?? "idle";
  const connected = phase === "connected";
  const active = ["connecting", "qr", "scanned", "connected"].includes(phase);
  const syncing =
    connected &&
    ["waiting", "loading"].includes(connection?.historyState ?? "idle");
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
      name="Zalo"
      logo={zaloLogo}
      status={labels[phase]}
      account={connected ? connection?.displayName : null}
      connected={connected}
    >
      {connection?.qr && ["qr", "scanned"].includes(phase) ? (
        <div className="mb-4 flex justify-center">
          <img
            src={connection.qr}
            width={240}
            height={240}
            alt="Mã QR đăng nhập Zalo"
            className="w-full max-w-60 rounded-xl bg-white p-3"
          />
        </div>
      ) : null}
      {connected ? (
        <div className="mb-3">
          <button
            disabled={busy || syncing}
            onClick={() =>
              void run(async () => {
                await api.syncZalo();
                setSyncRequested(true);
              })
            }
            className={`${secondaryButton} w-full`}
          >
            {syncing ? "Đang đồng bộ…" : "Đồng bộ tin nhắn"}
          </button>
          {syncRequested ? (
            <p
              role="status"
              className="mt-2 text-xs leading-5 text-[var(--ink-muted)]"
            >
              {syncing
                ? "Đang đồng bộ tin nhắn…"
                : connection?.historyState === "ready"
                  ? "Đã hoàn tất lượt đồng bộ."
                  : connection?.historyState === "empty"
                    ? "Chưa nhận thêm tin nhắn."
                    : connection?.historyState === "partial"
                      ? "Đã đồng bộ một phần tin nhắn. Bạn có thể thử lại."
                      : "Đã gửi yêu cầu đồng bộ."}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          disabled={busy || !isTauri()}
          onClick={() =>
            void run(() => (active ? api.disconnectZalo() : api.connectZalo()))
          }
          className={`${active ? secondaryButton : connectionButton} flex-1`}
        >
          {busy
            ? "Đang xử lý…"
            : active
              ? connected
                ? "Ngắt kết nối"
                : "Hủy đăng nhập"
              : "Kết nối"}
        </button>
        {connection?.hasSession ? (
          <button
            disabled={busy || !isTauri()}
            onClick={() => void run(() => api.disconnectZalo(true))}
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
