import { useState } from "react";
import { api, errorText } from "../api";
import type { Connection } from "../contracts";
export function MessengerPanel({
  onChange,
  onError,
  connection,
}: {
  connection: Connection | null;
  onChange: (value: Connection) => void;
  onError: (error: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [pin, setPin] = useState("");
  async function run(action: () => Promise<Connection>) {
    setBusy(true);
    try {
      const value = await action();
      onChange(value);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const phase = connection?.phase ?? "idle";
  const active = ["connecting", "connected"].includes(phase);
  return (
    <section
      aria-label="Tài khoản Messenger"
      className="my-6 rounded-2xl bg-[var(--brand-soft)] p-5"
    >
      <h2 className="text-base font-semibold">
        Messenger{connection?.displayName ? ` · ${connection.displayName}` : ""}
      </h2>
      <p role="status" className="my-3 text-sm">
        {phase === "connected"
          ? "Đã kết nối"
          : phase === "connecting"
            ? "Đang kết nối · hoàn tất đăng nhập trong cửa sổ Edge riêng"
            : phase === "error"
              ? "Kết nối không thành công"
              : "Chưa kết nối"}
      </p>
      {phase === "connected" ? (
        <p role="status" className="mb-3 text-sm text-[var(--ink-muted)]">
          {connection?.historyState === "ready"
            ? "Kho khóa lịch sử sẵn sàng. Chọn hội thoại để nạp tin cũ."
            : connection?.historyState === "loading"
              ? "Đang khôi phục hoặc nạp lịch sử…"
              : "Lịch sử mã hóa chưa sẵn sàng hoặc mới được nạp một phần."}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {phase === "connected" ? (
          <p className="w-full text-sm text-[var(--ink-muted)]">
            Đã nhận {connection?.decrypted ?? 0} tin mã hóa trong phiên này.{" "}
            {connection?.failures
              ? `${connection.failures} tin chưa giải mã được.`
              : ""}
          </p>
        ) : null}
        <button
          disabled={busy}
          onClick={() =>
            void run(() =>
              active ? api.disconnectMessenger() : api.connectMessenger(),
            )
          }
          className="rounded-xl bg-[var(--brand)] px-4 py-3 text-sm text-[var(--on-brand)]"
        >
          {active
            ? "Ngắt kết nối Messenger"
            : connection?.hasSession
              ? "Kết nối lại Messenger"
              : "Đăng nhập Messenger"}
        </button>
        {connection?.hasSession ? (
          <button
            disabled={busy}
            onClick={() => void run(() => api.disconnectMessenger(true))}
            className="rounded-xl px-4 py-3 text-sm"
          >
            Xóa phiên Messenger trên máy
          </button>
        ) : null}
      </div>
      <p className="mt-3 text-sm text-[var(--ink-muted)]">
        Tự nhập thông tin đăng nhập trong Edge. Phiên và trạng thái mã hóa được
        lưu bằng Windows DPAPI riêng của app.
      </p>
      {phase === "connected" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            const value = pin;
            setPin("");
            setBusy(true);
            void api
              .restoreMessengerHistory(value)
              .catch((e) => onError(errorText(e)))
              .finally(() => setBusy(false));
          }}
          className="mt-4 flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-2 text-sm">
            PIN khôi phục lịch sử mã hóa
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              className="rounded-xl bg-[var(--surface)] px-3 py-2"
            />
          </label>
          <button
            disabled={busy || !/^\d{6}$/.test(pin)}
            className="rounded-xl bg-[var(--selected)] px-4 py-3 text-sm"
          >
            Khôi phục lịch sử Messenger
          </button>
          <p className="w-full text-xs text-[var(--ink-muted)]">
            Chỉ thử PIN một lần trong mỗi kết nối. Không tự thử lại khi PIN sai.
          </p>
        </form>
      ) : null}
    </section>
  );
}
