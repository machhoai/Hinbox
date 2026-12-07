import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { api, errorText } from "../api";
import type { Connection } from "../contracts";
import messengerLogo from "../assets/platforms/messenger.svg";
import {
    PlatformCard,
    dangerSettingsButton,
    primarySettingsButton,
    settingsButton,
} from "./PlatformCard";
import { GlassButton } from "./liquid-glass/glass-button";
import {
    GlassDialog,
    GlassDialogClose,
    GlassDialogContent,
    GlassDialogDescription,
    GlassDialogTitle,
    GlassDialogTrigger,
} from "./liquid-glass/glass-dialog";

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
    const [pinOpen, setPinOpen] = useState(false);
    const [pinError, setPinError] = useState("");
    const desktop = isTauri();
    const [restored, setRestored] = useState(false);
    const phase = connection?.phase ?? "idle";
    const connected = phase === "connected";
    const active = ["connecting", "connected"].includes(phase);
    const restoreState = connection?.historyRestoreState ?? "idle";
    const restoring = restoreState === "loading";
    const validPin = /^\d{6}$/.test(pin);

    async function restoreHistory() {
        setBusy(true);
        setPinError("");
        setPin("");
        try {
            await api.restoreMessengerHistory(pin);
            setRestored(true);
        } catch (e) {
            setPinError(errorText(e));
        } finally {
            setBusy(false);
        }
    }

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
                <GlassDialog
                    open={pinOpen}
                    onOpenChange={(open) => {
                        setPinOpen(open);
                        if (!open) {
                            setPin("");
                            setPinError("");
                        }
                    }}
                >
                    <GlassDialogTrigger
                        className={`${settingsButton} w-full`}
                        pull={false}
                    >
                        Khôi phục tin nhắn
                    </GlassDialogTrigger>
                    <GlassDialogContent tint={0.7} blur={5}>
                        <div className="min-h-0 space-y-4  p-1">
                            <GlassDialogTitle>Khôi phục tin nhắn Messenger</GlassDialogTitle>
                            <GlassDialogDescription>
                                Nhập mã PIN của Messenger
                            </GlassDialogDescription>
                            <form
                                className="space-y-4"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    if (!busy && !restoring && validPin) void restoreHistory();
                                }}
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
                                        disabled={busy || restoring}
                                        onChange={(e) => setPin(e.target.value)}
                                        placeholder="Nhập mã PIN 6 chữ số"
                                        className="min-h-11 w-full focus:outline-none min-w-0 rounded-xl border border-[var(--control-border)] bg-[var(--surface)] px-3 py-2 font-normal text-[var(--ink)]"
                                    />
                                </label>
                                {pinError ? (
                                    <p role="alert" className="text-sm text-[var(--danger)]">
                                        {pinError}
                                    </p>
                                ) : null}
                                {restored || restoreState !== "idle" ? (
                                    <p role="status" className="text-sm">
                                        {restoreState === "ready"
                                            ? "Đã khôi phục khóa lịch sử. Tin nhắn đang được tải theo dữ liệu Messenger cung cấp."
                                            : restoreState === "failed"
                                                ? "Chưa khôi phục được lịch sử. Kiểm tra PIN và kết nối để thử lại."
                                                : restoreState === "unconfirmed"
                                                    ? "Messenger chưa xác nhận thiết bị khôi phục. Chưa thể xác nhận lịch sử đã sẵn sàng."
                                                    : "Đã gửi yêu cầu khôi phục. Đang chờ Messenger xác nhận."}
                                    </p>
                                ) : null}
                                <div className="flex flex-wrap justify-end gap-2">
                                    <GlassDialogClose className="min-h-11">Đóng</GlassDialogClose>
                                    <GlassButton
                                        type="submit"
                                        material="tinted"
                                        className={primarySettingsButton}
                                        pull={false}
                                        disabled={busy || restoring || !validPin}
                                    >
                                        {busy || restoring
                                            ? "Đang khôi phục…"
                                            : "Khôi phục tin nhắn"}
                                    </GlassButton>
                                </div>
                            </form>
                        </div>
                    </GlassDialogContent>
                </GlassDialog>
            ) : null}
            <div
                className={`grid gap-2 ${connection?.hasSession ? "grid-cols-2" : ""}`}
            >
                <GlassButton
                    disabled={busy || !desktop}
                    pull={false}
                    onClick={() =>
                        void run(() =>
                            active ? api.disconnectMessenger() : api.connectMessenger(),
                        )
                    }
                    material={active ? "clear" : "tinted"}
                    className={active ? settingsButton : primarySettingsButton}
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
                </GlassButton>
                {connection?.hasSession ? (
                    <GlassButton
                        disabled={busy || !desktop}
                        pull={false}
                        onClick={() => void run(() => api.disconnectMessenger(true))}
                        material="tinted"
                        className={dangerSettingsButton}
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
        </PlatformCard>
    );
}
