import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { mobileSyncApi, type MobileSyncView } from "../mobile-sync-api";
import { errorText } from "../api";
import { GlassButton } from "./liquid-glass/glass-button";
import { dangerSettingsButton, primarySettingsButton } from "./PlatformCard";
const labels: Record<string, string> = {
    idle: "",
    preparing: "Đang chuẩn bị đồng bộ…",
    requesting_phone: "Đang gửi yêu cầu đồng bộ đến điện thoại…",
    authenticating: "Đang kết nối Zalo…",
    waiting_phone: "Mở Zalo trên điện thoại và xác nhận đồng bộ tin nhắn.",
    downloading: "Đang tải tin nhắn từ điện thoại…",
    decoding: "Đang sắp xếp tin nhắn…",
    mapping: "Đang khôi phục hội thoại và người gửi…",
    preview: "Lịch sử đã tải về. Bạn có thể đồng bộ lại để cập nhật tin nhắn.",
    importing: "Đang cập nhật tin nhắn…",
    complete: "Đã cập nhật lịch sử tin nhắn.",
    failed: "Chưa đồng bộ được tin nhắn. Vui lòng thử lại.",
    cancelled: "Đã dừng đồng bộ. Tin nhắn đã tải vẫn được giữ.",
};
export function MobileHistorySync({ enabled }: { enabled: boolean }) {
    const [view, setView] = useState<MobileSyncView | null>(null),
        [busy, setBusy] = useState(false),
        [error, setError] = useState("");
    const phase = view?.phase ?? "idle";
    const active = [
        "preparing",
        "requesting_phone",
        "authenticating",
        "waiting_phone",
        "downloading",
        "decoding",
        "mapping",
        "importing",
    ].includes(phase);
    useEffect(() => {
        if (!isTauri()) return;
        let alive = true;
        let timer: ReturnType<typeof setTimeout>;
        async function poll() {
            try {
                const state = await mobileSyncApi.status();
                if (alive) setView(state);
            } catch {
                /* Older native builds do not support this command. */
            } finally {
                if (alive) timer = setTimeout(() => void poll(), 1000);
            }
        }
        void poll();
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, []);
    async function run(action: () => Promise<MobileSyncView | void>) {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            const next = await action();
            if (next) setView(next);
            else setView(await mobileSyncApi.status());
        } catch (e) {
            setError(errorText(e));
        } finally {
            setBusy(false);
        }
    }
    const status =
        phase === "failed" && view?.errorCode === "disk_full"
            ? "Ổ đĩa đã đầy. Giải phóng dung lượng rồi thử lại."
            : phase === "failed" && view?.errorCode === "sync_prepare_failed"
                ? "Chưa gửi được yêu cầu đồng bộ. Kiểm tra kết nối Zalo rồi thử lại."
                : phase === "failed" && view?.errorCode === "download_failed"
                    ? "Tải lịch sử bị gián đoạn. Kiểm tra kết nối mạng rồi đồng bộ lại."
                    : phase === "failed" && view?.errorCode === "identity_failed"
                        ? "Chưa lấy được thông tin hội thoại từ Zalo. Vui lòng thử lại sau."
                        : phase === "failed" && view?.errorCode === "history_read_failed"
                            ? "Chưa đọc được bản lịch sử. Tin nhắn hiện có vẫn được giữ."
                            : phase === "failed" &&
                                ["phone_sync_failed", "connector_timeout"].includes(
                                    view?.errorCode ?? "",
                                )
                                ? "Chưa nhận được lịch sử. Mở Zalo trên iPhone và xác nhận khi đồng bộ lại."
                                : phase === "complete" &&
                                    ((view?.preview?.archiveMessages ?? 0) > 0 ||
                                        (!view?.preview?.createsConversations &&
                                            (view?.preview?.excluded ?? 0) > 0))
                                    ? "Chưa đồng bộ đầy đủ tin nhắn từ điện thoại."
                                    : (labels[phase] ?? "Đang đồng bộ tin nhắn…");
    return (
        <section aria-label="Đồng bộ tin nhắn Zalo" className="my-4 space-y-3">
            <GlassButton
                material="tinted"
                pull={false}
                className={`${primarySettingsButton} w-full`}
                disabled={!enabled || busy || active || !isTauri()}
                onClick={() => void run(mobileSyncApi.start)}
            >
                {active ? "Đang đồng bộ…" : "Đồng bộ tin nhắn"}
            </GlassButton>
            <p
                role="status"
                aria-live="polite"
                className="text-xs leading-5 text-[var(--ink-muted)]"
            >
                {status}
            </p>
            {active ? (
                <div className="w-full flex justify-center">
                    <GlassButton
                        material="tinted"
                        pull={false}
                        className={`${dangerSettingsButton} mx-auto`}
                        disabled={busy}
                        onClick={() => void run(mobileSyncApi.cancel)}
                    >
                        Hủy đồng bộ
                    </GlassButton>
                </div>
            ) : null}
            {error ? (
                <p role="alert" className="text-xs text-[var(--danger)]">
                    {error}
                </p>
            ) : null}
        </section>
    );
}
