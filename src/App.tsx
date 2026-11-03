import { useCallback, useEffect, useState } from "react";
import {
    MessageCircle,
    Search,
    Inbox,
    Settings,
    ChevronLeft,
    FlaskConical,
    X,
    Check,
    ShieldCheck,
} from "lucide-react";
import { WindowTitleBar } from "./components/WindowTitleBar";
import appIcon from "../app-icon.svg";
import { ThemeSwitcher, ConversationRow } from "./components/DesignSystem";
import { ConversationPane } from "./components/ConversationPane";
import { ConversationInfo } from "./components/ConversationInfo";
import { previewConversations } from "./demo";
import { useThemePreference, setThemePreference } from "./theme";
import { useUI } from "./store";
import { api, errorText } from "./api";
import type { Snapshot, Diagnostics } from "./contracts";

export default function App() {
    const theme = useThemePreference();
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
        [error, setError] = useState(""),
        [busy, setBusy] = useState(false),
        [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null),
        [showSystem, setShowSystem] = useState(false),
        [preview, setPreview] = useState(false),
        [previewId, setPreviewId] = useState("preview-design"),
        [infoOpen, setInfoOpen] = useState(() => window.innerWidth >= 1180);
    const { selected, select, filter, setFilter, query, setQuery } = useUI();
    const [pinned, setPinned] = useState<string[]>(() => {
        try {
            const value: unknown = JSON.parse(
                localStorage.getItem("unified-inbox.pinned.v1") ??
                '["preview-design","preview-minh","preview-an"]',
            );
            return Array.isArray(value)
                ? value.filter((item): item is string => typeof item === "string")
                : [];
        } catch {
            return [];
        }
    });
    function togglePin(id: string) {
        const next = pinned.includes(id)
            ? pinned.filter((value) => value !== id)
            : [...pinned, id];
        setPinned(next);
        try {
            localStorage.setItem("unified-inbox.pinned.v1", JSON.stringify(next));
        } catch {
            /* Pinning remains usable for this session. */
        }
    }
    const onError = useCallback((message: string) => setError(message), []);
    useEffect(() => {
        let active = true;
        api
            .snapshot()
            .then((value) => {
                if (active) setSnapshot(value);
            })
            .catch((e) => {
                if (active) setError(errorText(e));
            });
        return () => {
            active = false;
        };
    }, []);
    async function seed() {
        setBusy(true);
        setError("");
        try {
            setSnapshot(await api.fixture());
            setPreview(false);
        } catch (e) {
            onError(errorText(e));
        } finally {
            setBusy(false);
        }
    }
    async function diagnose() {
        setBusy(true);
        setError("");
        try {
            setDiagnostics(await api.diagnostics());
        } catch (e) {
            onError(errorText(e));
        } finally {
            setBusy(false);
        }
    }
    const conversations = preview
        ? previewConversations
        : (snapshot?.conversations ?? []);
    const list = conversations
        .filter(
            (c) =>
                (filter === "all" || filter === c.platform) &&
                c.title.toLocaleLowerCase("vi").includes(query.toLocaleLowerCase("vi")),
        )
        .sort(
            (a, b) =>
                Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) ||
                b.updatedAt - a.updatedAt,
        );
    const current =
        conversations.find((c) => c.id === (preview ? previewId : selected)) ??
        list[0];
    const nav = [
        { id: "all" as const, name: "Tất cả", Icon: Inbox },
        { id: "messenger" as const, name: "Messenger", Icon: MessageCircle },
        { id: "zalo" as const, name: "Zalo", Icon: MessageCircle },
    ];
    return (
        <main className="flex h-dvh min-h-[640px] flex-col overflow-hidden bg-[var(--surface)] text-[var(--ink)]">
            <WindowTitleBar onError={onError} />
            <div className="relative flex min-h-0 flex-1 gap-2 bg-[var(--glass-rail)] pb-1 pr-1">
                <nav
                    aria-label="Điều hướng chính"
                    className="flex w-[92px] shrink-0 flex-col items-center bg-[var(--glass-rail)] px-2 py-5 text-white/70"
                >
                    <img src={appIcon} alt="UnifiedInbox" className="mb-8 size-10" />
                    <div className="w-full space-y-2">
                        {nav.map(({ id, name, Icon }) => (
                            <button
                                key={id}
                                aria-pressed={filter === id && !showSystem}
                                onClick={() => {
                                    setFilter(id);
                                    setShowSystem(false);
                                }}
                                className={`relative flex min-h-[69px] w-full flex-col items-center justify-center gap-2 rounded-2xl px-1 text-[10px] transition-colors duration-200 hover:bg-white/10 ${filter === id && !showSystem ? "bg-white/15 text-white" : ""}`}
                            >
                                <Icon size={21} />
                                <span>{name}</span>
                            </button>
                        ))}
                    </div>
                    <div className="mt-auto flex w-full flex-col items-center gap-4">
                        <button
                            aria-label="Hệ thống"
                            aria-pressed={showSystem}
                            onClick={() => setShowSystem(!showSystem)}
                            className={`flex w-full flex-col items-center gap-2 rounded-2xl py-3 text-[9px] hover:bg-white/10 ${showSystem ? "bg-white/15 text-white" : ""}`}
                        >
                            <Settings size={20} />
                            Hệ thống
                        </button>
                        <div className="h-px w-8 bg-white/20" />
                        <ThemeSwitcher value={theme} onChange={setThemePreference} />
                        <span className="text-[8px] text-white/50">G1 · LOCAL</span>
                    </div>
                </nav>
                <div className="flex min-w-0 flex-1 overflow-hidden rounded-xl bg-[var(--surface)]">
                    <section
                        aria-label="Danh sách hội thoại"
                        className="flex w-[320px] shrink-0 flex-col bg-[var(--surface)] p-3 max-[1250px]:w-[280px] max-[1100px]:w-[250px]"
                    >
                        <div className="sr-only">
                            <h2 className="text-base font-bold tracking-[-0.5px]">
                                Tin nhắn
                            </h2>
                            <span className="rounded-full bg-[var(--selected)] px-2 py-1 text-[9px] text-[var(--ink-muted)]">
                                {preview ? "Bản xem mẫu" : "Chưa kết nối"}
                            </span>
                        </div>
                        <label className="mb-4 flex items-center gap-2 rounded-xl bg-[var(--selected)] px-3 py-3">
                            <Search size={17} className="text-[var(--ink-muted)]" />
                            <input
                                aria-label="Tìm hội thoại"
                                placeholder="Tìm hội thoại…"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                className="w-full min-w-0 bg-transparent text-[11px] outline-none placeholder:text-[var(--ink-muted)]"
                            />
                        </label>
                        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                            {list.map((c) => (
                                <ConversationRow
                                    key={c.id}
                                    conversation={c}
                                    selected={current?.id === c.id}
                                    illustrated={preview}
                                    pinned={pinned.includes(c.id)}
                                    onPin={() => togglePin(c.id)}
                                    onSelect={() => {
                                        if (preview) setPreviewId(c.id);
                                        else select(c.id);
                                        setShowSystem(false);
                                    }}
                                />
                            ))}
                            {!list.length ? (
                                <p className="px-3 py-8 text-center text-xs leading-6 text-[var(--ink-muted)]">
                                    {query
                                        ? "Không tìm thấy hội thoại."
                                        : "Hội thoại của bạn sẽ xuất hiện ở đây sau khi kết nối."}
                                </p>
                            ) : null}
                        </div>
                        <div className="mt-3 border-t border-[var(--divider)] pt-3">
                            <button
                                onClick={() => {
                                    setPreview(!preview);
                                    setFilter("all");
                                    setQuery("");
                                    setShowSystem(false);
                                }}
                                className="flex w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--brand-soft)] px-2 py-3 text-[11px] font-semibold text-[var(--brand)]"
                            >
                                {preview ? (
                                    <ChevronLeft size={15} />
                                ) : (
                                    <FlaskConical size={15} />
                                )}{" "}
                                {preview ? "Về dữ liệu ứng dụng" : "Xem bản mẫu"}
                            </button>
                            {!preview ? (
                                <button
                                    disabled={busy}
                                    onClick={() => void seed()}
                                    className="mt-2 w-full rounded-lg p-2 text-[10px] text-[var(--ink-muted)] hover:bg-[var(--selected)]"
                                >
                                    Khám phá với dữ liệu mẫu
                                </button>
                            ) : (
                                <p className="px-2 pt-2 text-center text-[9px] leading-4 text-[var(--ink-subtle)]">
                                    Nội dung minh họa · không gửi tin thật
                                </p>
                            )}
                        </div>
                    </section>
                    <div className="relative flex min-w-0 flex-1 flex-col">
                        {error ? (
                            <div
                                role="alert"
                                className="flex items-center gap-2 bg-[var(--danger-surface)] px-4 py-2 text-xs text-[var(--danger)]"
                            >
                                <span className="flex-1">{error}</span>
                                <button
                                    aria-label="Đóng thông báo lỗi"
                                    onClick={() => setError("")}
                                >
                                    <X size={15} />
                                </button>
                            </div>
                        ) : null}
                        {showSystem ? (
                            <section className="min-h-0 flex-1 overflow-auto p-8">
                                <ShieldCheck size={30} className="mb-5 text-[var(--brand)]" />
                                <h1 className="text-2xl font-semibold">Hệ thống</h1>
                                <p className="mt-3 text-sm leading-7 text-[var(--ink-muted)]">
                                    Giai đoạn G1: chưa kết nối Messenger hoặc Zalo. Kiểm tra bên
                                    dưới chỉ sử dụng connector mẫu chạy trên máy.
                                </p>
                                <p className="mt-3 text-xs leading-6 text-[var(--ink-muted)]">
                                    Tin nhắn và bản nháp trong SQLite chưa mã hóa. Khóa phiên được
                                    bảo vệ bằng Windows DPAPI.
                                </p>
                                <button
                                    disabled={busy}
                                    onClick={() => void diagnose()}
                                    className="mt-6 rounded-[12px] bg-[var(--brand)] px-5 py-3 text-xs font-bold text-[var(--on-brand)]"
                                >
                                    {busy ? "Đang kiểm tra…" : "Chạy kiểm tra hệ thống"}
                                </button>
                                {diagnostics ? (
                                    <ul className="mt-6 space-y-3 text-xs">
                                        {[
                                            [diagnostics.heartbeat, "Heartbeat connector mẫu"],
                                            [diagnostics.checkpoint, "Checkpoint đã lưu trước ACK"],
                                            [diagnostics.vaultLargeBlob, "Kho bí mật DPAPI"],
                                            [diagnostics.shutdown, "Dừng connector có kiểm soát"],
                                        ].map(([ok, label]) => (
                                            <li
                                                key={String(label)}
                                                className="flex items-center gap-2"
                                            >
                                                <Check size={15} />
                                                {label}: {ok ? "Đạt" : "Chưa đạt"}
                                            </li>
                                        ))}
                                    </ul>
                                ) : null}
                            </section>
                        ) : current ? (
                            <ConversationPane
                                key={`${preview}-${current.id}`}
                                conversation={current}
                                preview={preview}
                                onError={onError}
                                infoOpen={infoOpen}
                                onToggleInfo={() => setInfoOpen(!infoOpen)}
                            />
                        ) : (
                            <section className="flex flex-1 flex-col items-center justify-center px-12 text-center">
                                <div className="mb-6 grid size-20 place-items-center rounded-[28px] bg-[var(--selected)] text-[var(--brand)]">
                                    <MessageCircle size={36} />
                                </div>
                                <h1 className="text-2xl font-semibold tracking-tight">
                                    Mọi cuộc trò chuyện,
                                    <br />
                                    một không gian.
                                </h1>
                                <p className="mt-4 max-w-xs text-xs leading-6 text-[var(--ink-muted)]">
                                    Chọn bản xem mẫu để khám phá giao diện nhắn tin, hình ảnh và
                                    thông tin nhóm.
                                </p>
                                <button
                                    onClick={() => {
                                        setPreview(true);
                                        setFilter("all");
                                        setQuery("");
                                    }}
                                    className="mt-6 rounded-[12px] bg-[var(--brand)] px-5 py-3 text-xs font-bold text-[var(--on-brand)]"
                                >
                                    Mở giao diện mẫu
                                </button>
                            </section>
                        )}
                    </div>
                </div>
                {current && !showSystem && infoOpen ? (
                    <>
                        <div className="hidden min-[1180px]:flex">
                            <ConversationInfo
                                conversation={current}
                                preview={preview}
                                onClose={() => setInfoOpen(false)}
                            />
                        </div>
                        <div className="min-[1180px]:hidden">
                            <ConversationInfo
                                overlay
                                conversation={current}
                                preview={preview}
                                onClose={() => setInfoOpen(false)}
                            />
                        </div>
                    </>
                ) : null}
            </div>
        </main>
    );
}
