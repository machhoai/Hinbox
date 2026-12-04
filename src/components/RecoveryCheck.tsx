import { useState, useEffect } from "react";
import { api, errorText } from "../api";
import type { Connection } from "../contracts";
import { settingsButton } from "./PlatformCard";
import { GlassButton } from "./liquid-glass/glass-button";
export function RecoveryCheck({
  ready,
  onError,
  messenger,
  zalo,
}: {
  ready: boolean;
  onError: (error: string) => void;
  messenger: Connection | null;
  zalo: Connection | null;
}) {
  const [started, setStarted] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [seenOffline, setSeenOffline] = useState({
    messenger: false,
    zalo: false,
  });
  const [failed, setFailed] = useState(false);
  const restored =
    seenOffline.messenger &&
    seenOffline.zalo &&
    messenger?.phase === "connected" &&
    zalo?.phase === "connected" &&
    elapsed >= 45;
  const finished = failed || elapsed >= 120 || restored;
  useEffect(() => {
    if (!started || finished) return;
    const timer = setInterval(() => {
      setElapsed(Math.min(120, Math.floor((Date.now() - started) / 1000)));
      setSeenOffline((previous) => {
        const m = previous.messenger || messenger?.phase === "connecting";
        const z = previous.zalo || zalo?.phase === "connecting";
        return m === previous.messenger && z === previous.zalo
          ? previous
          : { messenger: m, zalo: z };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [started, finished, messenger?.phase, zalo?.phase]);
  async function run() {
    setFailed(false);
    setSeenOffline({ messenger: false, zalo: false });
    setElapsed(0);
    setStarted(Date.now());
    const results = await Promise.allSettled([
      api.testRecovery("messenger"),
      api.testRecovery("zalo"),
    ]);
    const rejected = results.find((r) => r.status === "rejected");
    if (rejected?.status === "rejected") {
      setFailed(true);
      onError(errorText(rejected.reason));
    }
  }
  if (!import.meta.env.DEV) return null;
  return (
    <section aria-labelledby="system-recovery-title" className="p-5 pt-2">
      <h2 id="system-recovery-title" className="text-lg font-bold">
        Kiểm tra phục hồi G2
      </h2>
      <p className="my-3 text-sm text-[var(--ink-muted)]">
        Ngắt riêng đường truyền của hai connector trong 45 giây rồi tự kết nối
        lại. Mạng các ứng dụng khác vẫn hoạt động. Không tự gửi tin.
      </p>
      {started ? (
        <div
          role="status"
          aria-live="polite"
          className="mb-3 space-y-1 text-sm text-[var(--ink-muted)]"
        >
          <p>
            {failed
              ? "Không thể bắt đầu đầy đủ bài thử. Kiểm tra trạng thái từng tài khoản."
              : restored
                ? "Hai connector đã báo kết nối lại. Hãy đối chiếu tin nhận bù và tin trùng."
                : elapsed >= 120
                  ? "Chưa xác nhận phục hồi trong 120 giây. Kiểm tra và kết nối lại ở từng tài khoản."
                  : elapsed < 45
                    ? "Đang chờ hai connector hoàn tất khoảng ngắt 45 giây…"
                    : "Đã qua khoảng ngắt, đang chờ xác nhận kết nối lại…"}
          </p>
          <p>
            Messenger:{" "}
            {messenger?.phase === "connected" ? "đã kết nối" : "chưa kết nối"} ·
            Zalo: {zalo?.phase === "connected" ? "đã kết nối" : "chưa kết nối"}
          </p>
          <p>
            Kết nối lại chưa chứng minh nhận đủ tin. Đối chiếu các tin gửi từ
            thiết bị khác trong lúc ngắt; mỗi tin chỉ được xuất hiện một lần.
          </p>
        </div>
      ) : null}
      <GlassButton
        pull={false}
        disabled={!ready || (!!started && !finished)}
        onClick={() => void run()}
        className={settingsButton}
      >
        {started && !finished
          ? "Đang kiểm tra phục hồi…"
          : "Kiểm tra mất mạng 45 giây"}
      </GlassButton>
    </section>
  );
}
