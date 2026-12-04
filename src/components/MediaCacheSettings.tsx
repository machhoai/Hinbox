import { useEffect, useState } from "react";
import { richApi } from "../rich-api";
import { errorText } from "../api";
import { settingsButton } from "./PlatformCard";
import { GlassButton } from "./liquid-glass/glass-button";
import { GlassCard } from "./liquid-glass/glass-card";
import { GlassSelect } from "./liquid-glass/glass-select";

const retentionOptions = [
  { value: "0", label: "Không tự dọn (mặc định)" },
  { value: "7", label: "Sau 1 tuần" },
  { value: "30", label: "Sau 1 tháng" },
  { value: "90", label: "Sau 3 tháng" },
  { value: "180", label: "Sau 6 tháng" },
  { value: "365", label: "Sau 1 năm" },
];
export function MediaCacheSettings({
  onError,
}: {
  onError: (message: string) => void;
}) {
  const [status, setStatus] = useState<Awaited<
      ReturnType<typeof richApi.cache>
    > | null>(null),
    [operation, setOperation] = useState<"clear" | "retention" | null>(null);
  const busy = operation !== null;
  useEffect(() => {
    let active = true;
    void richApi
      .cache()
      .then((s) => {
        if (active) setStatus(s);
      })
      .catch((e) => {
        if (active) onError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [onError]);
  async function clear() {
    setOperation("clear");
    try {
      await richApi.clear();
      setStatus(await richApi.cache());
    } catch (e) {
      onError(errorText(e));
    } finally {
      setOperation(null);
    }
  }
  async function changeRetention(days: string | null) {
    if (days === null) return;
    setOperation("retention");
    try {
      await richApi.retention(Number(days));
      setStatus(await richApi.cache());
    } catch (e) {
      onError(errorText(e));
    } finally {
      setOperation(null);
    }
  }
  return (
    <section aria-labelledby="media-cache-title">
      <GlassCard
        material="tinted"
        shadow={false}
        className="h-full rounded-2xl border border-[var(--divider)] bg-[var(--surface-raised)] p-5"
      >
        <h2 id="media-cache-title" className="text-lg font-bold">
          Bộ nhớ media
        </h2>
        <p
          role="status"
          className="mt-1 text-sm leading-6 text-[var(--ink-muted)]"
        >
          {status
            ? `${(status.bytes / 1048576).toFixed(1)} MB · ${status.fileCount} tệp · không giới hạn dung lượng${status.freeBytes !== null ? ` · ổ đĩa còn ${(status.freeBytes / 1073741824).toFixed(1)} GB` : ""}`
            : "Đang đọc dung lượng…"}
        </p>
        <GlassSelect
          label="Tự động dọn media không sử dụng"
          className="mt-4 max-w-full"
          options={retentionOptions}
          placeholder="Chọn thời gian lưu"
          value={status ? String(status.ttlSeconds / 86400) : null}
          disabled={busy || !status}
          onValueChange={(days) => void changeRetention(days)}
        />
        <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)]">
          Dọn tệp đã tải và tệp chưa gửi. Tệp đang chờ gửi được giữ lại. Bạn có
          thể tải lại media còn trên nền tảng. Khi ổ đĩa đầy, ứng dụng báo lỗi
          và giữ dữ liệu đã có.
        </p>
        <GlassButton
          disabled={busy || !status}
          pull={false}
          onClick={() => void clear()}
          className={`${settingsButton} mt-4`}
        >
          {operation === "clear" ? "Đang dọn…" : "Dọn dẹp bộ nhớ ngay"}
        </GlassButton>
      </GlassCard>
    </section>
  );
}
