import { isTauri } from "@tauri-apps/api/core";
import { ConnectionPanel } from "./components/ConnectionPanel";
import { MessengerPanel } from "./components/MessengerPanel";
import { UpcomingPlatforms } from "./components/UpcomingPlatforms";
import { NotificationSettings } from "./components/NotificationSettings";
import { MediaCacheSettings } from "./components/MediaCacheSettings";
import { RecoveryCheck } from "./components/RecoveryCheck";
import { listen } from "@tauri-apps/api/event";
import type { Connection } from "./contracts";
import { useCallback, useEffect, useState } from "react";
import {
    MessageCircle,
    Search,
    ChevronLeft,
    FlaskConical,
    X,
    Check,
    Options,
    ChatBubbles,
} from "./icons";
import { PlatformFilters } from "./components/PlatformFilters";
import { WindowTitleBar } from "./components/WindowTitleBar";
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
    const [inboxPages, setInboxPages] = useState(1);
    const [loadingInbox, setLoadingInbox] = useState(false);
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [connection, setConnection] = useState<Connection | null>(null);
    const [messenger, setMessenger] = useState<Connection | null>(null);
    const messengerChanged = useCallback(
        (value: Connection) => setMessenger(value),
        [],
    );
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
                ? value.filter(
                    (item): item is string => typeof item === "string",
                )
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
            localStorage.setItem(
                "unified-inbox.pinned.v1",
                JSON.stringify(next),
            );
        } catch {
            /* Pinning remains usable for this session. */
        }
    }
    const onError = useCallback((message: string) => setError(message), []);
    useEffect(() => {
        const read = (event: Event) => {
            const id = (event as CustomEvent<string>).detail;
            setSnapshot((current) =>
                current
                    ? {
                        ...current,
                        conversations: current.conversations.map((c) =>
                            c.id === id ? { ...c, unread: 0 } : c,
                        ),
                    }
                    : current,
            );
        };
        window.addEventListener("inbox-read", read);
        return () => window.removeEventListener("inbox-read", read);
    }, []);
    useEffect(() => {
        if (!isTauri()) return;
        let active = true;
        const pending = listen<string>("open-conversation", (event) => {
            if (!active) return;
            setPreview(false);
            setShowSystem(false);
            useUI.getState().setFilter("all");
            useUI.getState().setQuery("");
            useUI.getState().select(event.payload);
        });
        return () => {
            active = false;
            void pending.then((unlisten) => unlisten()).catch(() => { });
        };
    }, []);
    useEffect(() => {
        let active = true;
        api.snapshot(inboxPages)
            .then((value) => {
                if (active) setSnapshot(value);
            })
            .catch((e) => {
                if (active) setError(errorText(e));
            });
        return () => {
            active = false;
        };
    }, [inboxPages]);
    useEffect(() => {
        if (!isTauri()) return;
        let active = true;
        let timer: ReturnType<typeof setTimeout>;
        async function refresh() {
            try {
                const [value, snapshot, messengerValue] =
                    await Promise.allSettled([
                        api.connection(),
                        api.snapshot(inboxPages),
                        api.messengerConnection(),
                    ]);
                if (active) {
                    if (value.status === "fulfilled")
                        setConnection(value.value);
                    if (snapshot.status === "fulfilled")
                        setSnapshot(snapshot.value);
                    if (messengerValue.status === "fulfilled")
                        setMessenger(messengerValue.value);
                }
            } catch {
                /* Explicit connect actions show errors; a transient polling failure does not erase cached data. */
            } finally {
                if (active) timer = setTimeout(() => void refresh(), 2000);
            }
        }
        void refresh();
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [inboxPages]);
    async function loadMoreInbox() {
        if (loadingInbox) return;
        setLoadingInbox(true);
        try {
            const next = await api.snapshot(inboxPages + 1);
            setInboxPages((n) => n + 1);
            setSnapshot(next);
        } catch (e) {
            onError(errorText(e));
        } finally {
            setLoadingInbox(false);
        }
    }
    function connectionChanged(value: Connection) {
        setConnection(value);
        if (value.phase === "connecting") {
            setPreview(false);
            setFilter("all");
            setQuery("");
            select(null);
        }
    }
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
                (!unreadOnly || c.unread > 0) &&
                c.title
                    .toLocaleLowerCase("vi")
                    .includes(query.toLocaleLowerCase("vi")),
        )
        .sort(
            (a, b) =>
                Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) ||
                b.updatedAt - a.updatedAt,
        );
    const current =
        list.find((c) => c.id === (preview ? previewId : selected)) ?? list[0];
    useEffect(() => {
        if (!preview && current && selected === null) select(current.id);
    }, [preview, current, selected, select]);
    return (
        <main className="flex h-dvh min-h-[640px] flex-col overflow-hidden bg-[var(--surface)] text-[var(--ink)]">
            <WindowTitleBar onError={onError} />
            <div className="relative flex min-h-0 flex-1 gap-2 bg-[var(--glass-rail)] pb-1 pr-1">
                <nav
                    aria-label="Điều hướng chính"
                    className="flex w-[84px] shrink-0 flex-col items-center bg-[var(--glass-rail)] px-2 pr-0 text-white/70"
                >
                    {/* <img src={appIcon} alt="UnifiedInbox" className="mb-2 size-10" /> */}
                    <button
                        type="button"
                        aria-label="Tin nhắn"
                        aria-pressed={!showSystem}
                        onClick={() => setShowSystem(false)}
                        className={`flex w-full aspect-square flex-col items-center justify-center gap-2 rounded-2xl text-[10px] transition-colors hover:bg-white/10 ${!showSystem ? "bg-white/15 text-white" : ""}`}
                    >
                        <ChatBubbles size={23} />
                        <span>Tin nhắn</span>
                    </button>
                    <div className="mt-auto flex w-full flex-col items-center">
                        <button
                            aria-label="Hệ thống"
                            aria-pressed={showSystem}
                            onClick={() => setShowSystem(!showSystem)}
                            className={`flex w-full flex-col items-center gap-2 rounded-2xl py-3 text-[10px] hover:bg-white/10 ${showSystem ? "bg-white/15 text-white" : ""}`}
                        >
                            <Options size={23} />
                            Hệ thống
                        </button>
                        <ThemeSwitcher
                            value={theme}
                            onChange={setThemePreference}
                        />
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
                                {preview
                                    ? "Bản xem mẫu"
                                    : connection?.phase === "connected"
                                        ? "Zalo đã kết nối"
                                        : "Chưa kết nối"}
                            </span>
                        </div>
                        <label className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--selected)] px-3 py-3">
                            <Search
                                size={17}
                                className="text-[var(--ink-muted)]"
                            />
                            <input
                                aria-label="Tìm hội thoại"
                                placeholder="Tìm hội thoại…"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                className="w-full min-w-0 bg-transparent text-[11px] outline-none placeholder:text-[var(--ink-muted)]"
                            />
                        </label>
                        <PlatformFilters
                            value={filter}
                            onChange={(value) => {
                                setFilter(value);
                                setShowSystem(false);
                            }}
                        />
                        <button
                            type="button"
                            aria-pressed={unreadOnly}
                            onClick={() => setUnreadOnly(!unreadOnly)}
                            className="mb-2 rounded-xl bg-[var(--selected)] px-3 py-2 text-left text-sm text-[var(--ink)]"
                        >
                            {unreadOnly
                                ? "Đang lọc: chưa đọc"
                                : "Chỉ hiện chưa đọc"}
                        </button>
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
                            {!preview && snapshot?.conversationNext ? (
                                <div className="px-2 py-3">
                                    <p className="mb-2 text-xs text-[var(--ink-muted)]">
                                        Bộ lọc và tìm kiếm áp dụng cho{" "}
                                        {conversations.length} hội thoại đã tải.
                                    </p>
                                    <button
                                        aria-busy={loadingInbox}
                                        disabled={loadingInbox}
                                        onClick={() => void loadMoreInbox()}
                                        className="min-h-11 w-full rounded-xl bg-[var(--selected)] px-3 py-2 text-sm text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
                                    >
                                        {loadingInbox
                                            ? "Đang tải hội thoại…"
                                            : "Tải thêm hội thoại"}
                                    </button>
                                </div>
                            ) : null}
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
                                {preview
                                    ? "Về dữ liệu ứng dụng"
                                    : "Xem bản mẫu"}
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
                            <section className="min-h-0 flex-1 overflow-auto p-2">
                                <span className="flex gap-2 mt-2">
                                    <Options
                                        size={30}
                                        className="mb-5 text-[var(--brand)]"
                                    />
                                    <h1 className="text-2xl font-semibold">
                                        Hệ thống
                                    </h1>
                                </span>
                                <section
                                    aria-label="Kết nối tài khoản"
                                    className=""
                                >
                                    <h2 className="text-lg font-bold">
                                        Kết nối tài khoản
                                    </h2>
                                    <p className="mt-1 text-sm text-[var(--ink-muted)]">
                                        Quản lý các tài khoản của bạn trong một
                                        hộp thư.
                                    </p>
                                    <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] items-stretch gap-4">
                                        <ConnectionPanel
                                            connection={connection}
                                            onChange={connectionChanged}
                                            onError={onError}
                                        />
                                        <MessengerPanel
                                            connection={messenger}
                                            onChange={messengerChanged}
                                            onError={onError}
                                        />
                                        <UpcomingPlatforms />
                                    </div>
                                </section>
                                <NotificationSettings onError={onError} />
                                <MediaCacheSettings onError={onError} />
                                <details className="mt-6 rounded-2xl border border-[var(--divider)] p-5">
                                    <summary className="text-sm font-semibold">
                                        Kiểm tra hệ thống
                                    </summary>
                                    <RecoveryCheck
                                        messenger={messenger}
                                        zalo={connection}
                                        ready={
                                            connection?.phase === "connected" &&
                                            messenger?.phase === "connected"
                                        }
                                        onError={onError}
                                    />
                                    <button
                                        disabled={busy}
                                        onClick={() => void diagnose()}
                                        className="mt-6 rounded-[12px] bg-[var(--brand)] px-5 py-3 text-xs font-bold text-[var(--on-brand)]"
                                    >
                                        {busy
                                            ? "Đang kiểm tra…"
                                            : "Chạy kiểm tra hệ thống"}
                                    </button>
                                    {diagnostics ? (
                                        <ul className="mt-6 space-y-3 text-xs">
                                            {[
                                                [
                                                    diagnostics.heartbeat,
                                                    "Heartbeat connector mẫu",
                                                ],
                                                [
                                                    diagnostics.checkpoint,
                                                    "Checkpoint đã lưu trước ACK",
                                                ],
                                                [
                                                    diagnostics.vaultLargeBlob,
                                                    "Kho bí mật DPAPI",
                                                ],
                                                [
                                                    diagnostics.shutdown,
                                                    "Dừng connector có kiểm soát",
                                                ],
                                            ].map(([ok, label]) => (
                                                <li
                                                    key={String(label)}
                                                    className="flex items-center gap-2"
                                                >
                                                    <Check size={15} />
                                                    {label}:{" "}
                                                    {ok ? "Đạt" : "Chưa đạt"}
                                                </li>
                                            ))}
                                        </ul>
                                    ) : null}
                                </details>
                            </section>
                        ) : current ? (
                            <ConversationPane
                                key={`${preview}-${current.id}`}
                                conversation={current}
                                canSend={
                                    !preview &&
                                    !current.fixture &&
                                    (current.platform === "zalo"
                                        ? connection?.phase === "connected"
                                        : messenger?.phase === "connected")
                                }
                                preview={preview}
                                onError={onError}
                                infoOpen={infoOpen}
                                onToggleInfo={() => setInfoOpen(!infoOpen)}
                            />
                        ) : query || filter !== "all" ? (
                            <section className="flex min-w-0 flex-1 flex-col items-center justify-center px-10 text-center">
                                <Search
                                    size={32}
                                    className="mb-5 text-[var(--ink-subtle)]"
                                />
                                <h1 className="text-xl font-semibold">
                                    Không có hội thoại phù hợp
                                </h1>
                                <p className="mt-3 max-w-xs text-xs leading-6 text-[var(--ink-muted)]">
                                    Thử đổi từ khóa hoặc nền tảng để tìm cuộc
                                    trò chuyện của bạn.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setFilter("all");
                                        setQuery("");
                                    }}
                                    className="mt-5 rounded-[12px] bg-[var(--brand-soft)] px-4 py-3 text-xs font-semibold text-[var(--brand)]"
                                >
                                    Xóa bộ lọc
                                </button>
                            </section>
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
                                    Chọn bản xem mẫu để khám phá giao diện nhắn
                                    tin, hình ảnh và thông tin nhóm.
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
