import { useState, useEffect } from "react";
import { api, errorText } from "../api";
export function RecoveryCheck({
  ready,
  onError,
}: {
  ready: boolean;
  onError: (error: string) => void;
}) {
  const [until, setUntil] = useState(0);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(
      () => setUntil(0),
      Math.max(0, until - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [until]);
  async function run() {
    setUntil(Date.now() + 60000);
    try {
      await Promise.all([
        api.testRecovery("messenger"),
        api.testRecovery("zalo"),
      ]);
    } catch (e) {
      onError(errorText(e));
    }
  }
  if (!import.meta.env.DEV) return null;
  return (
    <section className="my-6 rounded-2xl bg-[var(--brand-soft)] p-5">
      <h2 className="text-base font-semibold">Kiểm tra phục hồi G2</h2>
      <p className="my-3 text-sm text-[var(--ink-muted)]">
        Ngắt riêng đường truyền của hai connector trong 45 giây rồi tự kết nối
        lại. Mạng của các ứng dụng khác vẫn hoạt động. Không tự gửi tin.
      </p>
      <button
        disabled={!ready || !!until}
        onClick={() => void run()}
        className="rounded-xl bg-[var(--selected)] px-4 py-3 text-sm"
      >
        {until ? "Đang kiểm tra phục hồi…" : "Kiểm tra mất mạng 45 giây"}
      </button>
    </section>
  );
}
