import { useEffect, useState } from "react";
import { richApi } from "../rich-api";
import { errorText } from "../api";
export function MediaCacheSettings({
    onError,
}: {
    onError: (message: string) => void;
}) {
    const [status, setStatus] = useState<Awaited<
        ReturnType<typeof richApi.cache>
    > | null>(null),
        [busy, setBusy] = useState(false);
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
        setBusy(true);
        try {
            await richApi.clear();
            setStatus(await richApi.cache());
        } catch (e) {
            onError(errorText(e));
        } finally {
            setBusy(false);
        }
    }
    return (
        <section className="mt-2">
            <h2 className="text-lg font-semibold">Bộ nhớ media</h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {status
                    ? `${(status.bytes / 1048576).toFixed(1)} MB · ${status.fileCount} tệp · không giới hạn dung lượng${status.freeBytes !== null ? ` · ổ đĩa còn ${(status.freeBytes / 1073741824).toFixed(1)} GB` : ""}`
                    : "Đang đọc dung lượng…"}
            </p>
            <label className="mt-4 flex flex-wrap items-center gap-3 text-sm">
                Tự động dọn media không sử dụng
                <select
                    aria-label="Thời gian tự dọn media"
                    value={status ? status.ttlSeconds / 86400 : 0}
                    disabled={busy || !status}
                    className="min-h-10 rounded-lg bg-[var(--selected)] px-3 text-[var(--ink)]"
                    onChange={(e) => {
                        setBusy(true);
                        void richApi
                            .retention(Number(e.target.value))
                            .then(() => richApi.cache())
                            .then(setStatus)
                            .catch((e) => onError(errorText(e)))
                            .finally(() => setBusy(false));
                    }}
                >
                    {[
                        [0, "Không tự dọn (mặc định)"],
                        [7, "Sau 1 tuần"],
                        [30, "Sau 1 tháng"],
                        [90, "Sau 3 tháng"],
                        [180, "Sau 6 tháng"],
                        [365, "Sau 1 năm"],
                    ].map(([days, label]) => (
                        <option key={days} value={days}>
                            {label}
                        </option>
                    ))}
                </select>
            </label>
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
                Media được giữ cho đến khi bạn dọn hoặc bật tự dọn. Khi ổ đĩa đầy, app
                báo lỗi và giữ nguyên dữ liệu đã có.
            </p>
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
                Dọn tệp đã tải và tệp chưa gửi. Tệp đang chờ gửi được giữ lại; có thể
                tải lại media còn trên nền tảng.
            </p>
            <button
                disabled={busy || !status}
                onClick={() => void clear()}
                className="mt-3 min-h-9 rounded-lg bg-[var(--selected)] px-4 text-sm disabled:opacity-40"
            >
                {busy ? "Đang dọn…" : "Dọn dẹp bộ nhớ ngay"}
            </button>
        </section>
    );
}
