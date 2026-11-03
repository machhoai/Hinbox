import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";

export function WindowTitleBar({
    onError,
}: {
    onError: (message: string) => void;
}) {
    const native = isTauri();
    async function act(action: "minimize" | "toggleMaximize" | "close") {
        if (!native) return;
        try {
            await getCurrentWindow()[action]();
        } catch {
            onError("Không thể điều khiển cửa sổ. Hãy thử lại.");
        }
    }
    return (
        <header
            aria-label="Thanh tiêu đề ứng dụng"
            className="flex h-7 shrink-0 select-none items-center bg-[var(--glass-rail)] text-white/65"
        >
            <div
                data-tauri-drag-region
                className="flex h-full min-w-0 flex-1 items-center gap-3 pl-5 text-[11px]"
            >
                <span
                    data-tauri-drag-region
                    className="font-bold tracking-wide text-white/85"
                >
                    UnifiedInbox
                </span>
            </div>
            <div className="flex h-full shrink-0 items-center">
                <button
                    type="button"
                    disabled={!native}
                    aria-label="Thu nhỏ cửa sổ"
                    title="Thu nhỏ"
                    onClick={() => void act("minimize")}
                    className="grid h-full w-12 place-items-center transition-colors hover:bg-white/10 focus-visible:-outline-offset-4"
                >
                    <Minus size={15} />
                </button>
                <button
                    type="button"
                    disabled={!native}
                    aria-label="Phóng to hoặc khôi phục cửa sổ"
                    title="Phóng to / Khôi phục"
                    onClick={() => void act("toggleMaximize")}
                    className="grid h-full w-12 place-items-center transition-colors hover:bg-[var(--selected)] focus-visible:-outline-offset-4"
                >
                    <Square size={12} />
                </button>
                <button
                    type="button"
                    disabled={!native}
                    aria-label="Đóng ứng dụng"
                    title="Đóng"
                    onClick={() => void act("close")}
                    className="grid h-full w-12 place-items-center transition-colors hover:bg-[var(--danger)] hover:text-[var(--surface-raised)] focus-visible:-outline-offset-4"
                >
                    <X size={17} />
                </button>
            </div>
        </header>
    );
}
