import { useState } from "react";
import { MobileHistorySync } from "./MobileHistorySync";
import { isTauri } from "@tauri-apps/api/core";
import { api, errorText } from "../api";
import type { Connection } from "../contracts";
import zaloLogo from "../assets/platforms/zalo.svg";
import {
    PlatformCard,
    dangerSettingsButton,
    primarySettingsButton,
    settingsButton,
} from "./PlatformCard";
import { GlassButton } from "./liquid-glass/glass-button";
import {
    GlassDialog,
    GlassDialogContent,
    GlassDialogDescription,
    GlassDialogTitle,
    GlassDialogTrigger,
} from "./liquid-glass/glass-dialog";

const labels = {
    idle: "Chưa kết nối",
    auth_required: "Vui lòng đăng nhập Zalo để kết nối",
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
    const [qrDismissed, setQrDismissed] = useState(false);
    const [qrError, setQrError] = useState("");
    const desktop = isTauri();
    const phase = connection?.phase ?? "idle";
    const connected = phase === "connected";
    const active = ["connecting", "qr", "scanned", "connected"].includes(phase);
    const qr = phase === "qr" || phase === "scanned" ? connection?.qr : null;
    async function run(action: () => Promise<Connection>, reportError = onError) {
        setBusy(true);
        try {
            onChange(await action());
        } catch (e) {
            reportError(errorText(e));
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
            {connection?.hasSession ? (
                <GlassDialog>
                    <GlassDialogTrigger
                        className={`${settingsButton} w-full`}
                        pull={false}
                    >
                        Đồng bộ tin nhắn
                    </GlassDialogTrigger>
                    <GlassDialogContent tint={0.94}>
                        <div className="min-h-0 p-1">
                            <GlassDialogTitle>Đồng bộ tin nhắn Zalo</GlassDialogTitle>
                            <GlassDialogDescription className="mt-2">
                                Xác nhận yêu cầu trên điện thoại để tải lịch sử tin nhắn.
                            </GlassDialogDescription>
                            <MobileHistorySync enabled />
                        </div>
                    </GlassDialogContent>
                </GlassDialog>
            ) : null}
            <div
                className={`grid gap-2 ${connection?.hasSession ? "grid-cols-2" : ""}`}
            >
                <GlassButton
                    material={active ? "clear" : "tinted"}
                    className={active ? settingsButton : primarySettingsButton}
                    disabled={busy || !desktop}
                    aria-haspopup={qr ? "dialog" : undefined}
                    pull={false}
                    tint={0.5}
                    onClick={() => {
                        setQrDismissed(false);
                        setQrError("");
                        if (!qr)
                            void run(() =>
                                active ? api.disconnectZalo() : api.connectZalo(),
                            );
                    }}
                >
                    {busy
                        ? "Đang xử lý…"
                        : qr
                            ? "Xem mã QR"
                            : active
                                ? connected
                                    ? "Ngắt kết nối"
                                    : "Hủy đăng nhập"
                                : !connection?.hasSession || phase === "auth_required"
                                    ? "Đăng nhập"
                                    : "Kết nối lại"}
                </GlassButton>
                {connection?.hasSession ? (
                    <GlassButton
                        material="tinted"
                        className={dangerSettingsButton}
                        disabled={busy || !desktop}
                        pull={false}
                        onClick={() => void run(() => api.disconnectZalo(true))}
                    >
                        Đăng xuất
                    </GlassButton>
                ) : null}
            </div>
            {!desktop ? (
                <p className="text-xs text-[var(--ink-muted)]">
                    Kết nối trong ứng dụng desktop.
                </p>
            ) : null}
            <GlassDialog
                open={!!qr && !qrDismissed}
                onOpenChange={(open) => setQrDismissed(!open)}
            >
                <GlassDialogContent tint={0.94}>
                    <div className="min-h-0 space-y-4 p-1">
                        <GlassDialogTitle>Đăng nhập Zalo</GlassDialogTitle>
                        <GlassDialogDescription role="status">
                            {labels[phase]}
                        </GlassDialogDescription>
                        {qr ? (
                            <img
                                src={qr}
                                width={224}
                                height={224}
                                alt="Mã QR đăng nhập Zalo"
                                className="mx-auto w-full max-w-56 rounded-xl bg-white p-3"
                            />
                        ) : null}
                        {qrError ? (
                            <p role="alert" className="text-sm text-[var(--danger)]">
                                {qrError}
                            </p>
                        ) : null}
                        <div className="flex flex-wrap justify-center gap-2">
                            <GlassButton
                                material="tinted"
                                tint={0.5}
                                className={dangerSettingsButton}
                                disabled={busy || !desktop}
                                pull={false}
                                onClick={() => {
                                    setQrError("");
                                    void run(() => api.disconnectZalo(), setQrError);
                                }}
                            >
                                Hủy đăng nhập
                            </GlassButton>
                        </div>
                    </div>
                </GlassDialogContent>
            </GlassDialog>
        </PlatformCard>
    );
}
