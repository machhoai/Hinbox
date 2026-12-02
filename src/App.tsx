import { isTauri } from "@tauri-apps/api/core";
import { MenuCheckboxItem } from "@ui-sdk/react/menu";
import { ConnectionPanel } from "./components/ConnectionPanel";
import { MessengerMailbox } from "./components/MessengerMailbox";
import { MessengerPanel } from "./components/MessengerPanel";
import { UpcomingPlatforms } from "./components/UpcomingPlatforms";
import { NotificationSettings } from "./components/NotificationSettings";
import { MediaCacheSettings } from "./components/MediaCacheSettings";
import { RecoveryCheck } from "./components/RecoveryCheck";
import { listen } from "@tauri-apps/api/event";
import type { Connection } from "./contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { watchDatabase } from "./database-updates";
import { retainData, retainSnapshot } from "./poll-data";
import { AlertCircle, MessageCircle, Search, X, Options, ChatBubbles, Users, Check } from "./icons";
import { PlatformFilters } from "./components/PlatformFilters";
import { GlassSearch } from "./components/liquid-glass/glass-search";
import { GlassTabs } from "./components/liquid-glass/glass-tabs";
import { GlassButtonGroup, GlassButtonGroupItem } from "./components/liquid-glass/glass-button-group";
import {
    GlassDropdownMenu,
    GlassDropdownMenuContent,
    GlassDropdownMenuTrigger,
} from "./components/liquid-glass/glass-dropdown-menu";
import { WindowTitleBar } from "./components/WindowTitleBar";
import { ThemeSwitcher, ConversationPin, ConversationRowContent } from "./components/DesignSystem";
import { ConversationPane } from "./components/ConversationPane";
import { ConversationInfo } from "./components/ConversationInfo";
import { ConversationBackground } from "./components/ConversationBackground";
import { ContactsPane } from "./components/ContactsPane";
import type { OpenContact } from "./contacts-api";
import { useDarkTheme, useThemePreference, setThemePreference } from "./theme";
import { useMessengerTheme } from "./messenger-theme";
import { useUI } from "./store";
import { api, errorText } from "./api";
import type { Snapshot } from "./contracts";
const inboxSearchOptics = { shadow: 0 };

export default function App() {
    const theme = useThemePreference();
    const darkTheme = useDarkTheme();
    const [showContacts, setShowContacts] = useState(false);
    const [openedContact, setOpenedContact] = useState<OpenContact | null>(null);
    const inboxLoadLock = useRef(false);
    const inboxOptionsButton = useRef<HTMLButtonElement>(null);
    const searchPageRequest = useRef("");
    const [inboxPages, setInboxPages] = useState(1);
    const [loadingInbox, setLoadingInbox] = useState(false);
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [connection, setConnection] = useState<Connection | null>(null);
    const [messenger, setMessenger] = useState<Connection | null>(null);
    const messengerChanged = useCallback(
        (value: Connection) => setMessenger(current => retainData(current, value)),
        [],
    );
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
        [error, setError] = useState(""),
        [showSystem, setShowSystem] = useState(false),
        [infoOpen, setInfoOpen] = useState(false);
    const { selected, select, filter, setFilter, query, setQuery } = useUI();
    const [pinned, setPinned] = useState<string[]>(() => {
        try {
            const value: unknown = JSON.parse(
                localStorage.getItem("unified-inbox.pinned.v1") ?? "[]",
            );
            const clean = Array.isArray(value)
                ? value.filter(
                    (item): item is string =>
                        typeof item === "string" &&
                        !item.startsWith("preview-") &&
                        !item.startsWith("fixture-"),
                )
                : [];
            if (Array.isArray(value) && clean.length !== value.length)
                localStorage.setItem("unified-inbox.pinned.v1", JSON.stringify(clean));
            return clean;
        } catch {
            return [];
        }
    });
    const togglePin = useCallback((id: string) => {
        const next = pinned.includes(id)
            ? pinned.filter((value) => value !== id)
            : [...pinned, id];
        setPinned(next);
        try {
            localStorage.setItem("unified-inbox.pinned.v1", JSON.stringify(next));
        } catch {
            /* Pinning remains usable for this session. */
        }
    }, [pinned]);
    const selectConversation = useCallback((id: string) => {
        select(id);
        setShowSystem(false);
        setShowContacts(false);
        setOpenedContact(value => value?.conversation.id === id ? value : null);
    }, [select]);
    const toggleInfo = useCallback(() => setInfoOpen(value => !value), []);
    const closeInfo = useCallback(() => setInfoOpen(false), []);
    const onError = useCallback((message: string) => setError(message), []);
    useEffect(() => {
        const read = (event: Event) => {
            const id = (event as CustomEvent<string>).detail;
            setSnapshot((current) =>
                current
                    ? retainSnapshot(current, {
                        ...current,
                        conversations: current.conversations.map((c) =>
                            c.id === id && c.unread !== 0 ? { ...c, unread: 0 } : c,
                        ),
                    })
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
            setShowSystem(false);
            setShowContacts(false);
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
        const stop = watchDatabase(async () => {
            try {
                const value = await api.snapshot(inboxPages);
                if (active) setSnapshot(current => retainSnapshot(current, value));
            } catch (e) {
                if (active) setError(errorText(e));
                throw e;
            }
        });
        return () => { active = false; stop(); };
    }, [inboxPages]);
    useEffect(() => {
        if (!isTauri()) return;
        let active = true;
        let timer: ReturnType<typeof setTimeout>;
        async function refresh() {
            try {
                const [value, messengerValue] = await Promise.allSettled([
                    api.connection(),
                    api.messengerConnection(),
                ]);
                if (active) {
                    if (value.status === "fulfilled") setConnection(current => retainData(current, value.value));
                    if (messengerValue.status === "fulfilled")
                        setMessenger(current => retainData(current, messengerValue.value));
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
    }, []);
    const loadMoreInbox = useCallback(async () => {
        if (inboxLoadLock.current) return;
        inboxLoadLock.current = true;
        setLoadingInbox(true);
        try {
            const next = await api.snapshot(inboxPages + 1);
            setInboxPages((n) => n + 1);
            setSnapshot(current => retainSnapshot(current, next));
        } catch (e) {
            onError(errorText(e));
        } finally {
            inboxLoadLock.current = false;
            setLoadingInbox(false);
        }
    }, [inboxPages, onError]);
    useEffect(() => {
        if (!query) {
            searchPageRequest.current = "";
            return;
        }
        if (!snapshot?.conversationNext) return;
        const key = `${query}\0${snapshot.conversationNext.updatedAt}\0${snapshot.conversationNext.id}`;
        if (searchPageRequest.current === key) return;
        searchPageRequest.current = key;
        void loadMoreInbox();
    }, [query, snapshot?.conversationNext, loadMoreInbox]);
    function connectionChanged(value: Connection) {
        setConnection(current => retainData(current, value));
        if (value.phase === "connecting") {
            setFilter("all");
            setQuery("");
            select(null);
            setOpenedContact(null);
        }
    }
    const conversations = (snapshot?.conversations ?? []).filter(
        (c) => !c.fixture,
    );
    const list = conversations
        .filter(
            (c) =>
                (filter === "all" || filter === c.platform) &&
                (!unreadOnly || c.unread > 0) &&
                [c.title, c.originalTitle].some(name =>
                    name?.toLocaleLowerCase("vi").includes(query.toLocaleLowerCase("vi")),
                ),
        )
        .sort(
            (a, b) =>
                Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) ||
                b.updatedAt - a.updatedAt,
        );
    const current =
        list.find((c) => c.id === selected) ??
        (openedContact?.conversation.id === selected
            ? openedContact.conversation
            : list[0]);
    const messengerId = current?.platform === "messenger" && !current.fixture ? current.id : null;
    const messengerTheme = useMessengerTheme(messengerId);
    const conversationTheme = !showSystem && !showContacts ? messengerTheme?.style : undefined;
    const wallpaper = showSystem || showContacts || !messengerId
        ? null
        : messengerTheme !== undefined
            ? messengerTheme?.wallpaper[darkTheme ? "dark" : "light"] ?? null
            : undefined;
    useEffect(() => {
        if (current && selected === null) select(current.id);
    }, [current, selected, select]);
    return (
        <main className="flex h-dvh min-h-[640px] flex-col overflow-hidden bg-[var(--surface)] text-[var(--ink)]">
            <WindowTitleBar onError={onError} />
            <div
                style={conversationTheme}
                data-conversation-palette={conversationTheme?.["--messenger-tint-light"] ? "" : undefined}
                className="conversation-workspace relative flex min-h-0 flex-1 gap-2 bg-[var(--glass-rail)] pb-1 pr-1"
            >
                <nav
                    aria-label="Điều hướng chính"
                    className="flex w-[84px] shrink-0 flex-col items-center bg-[var(--glass-rail)] px-2 pr-0 text-white/70"
                >
                    <button
                        type="button"
                        aria-label="Tin nhắn"
                        aria-pressed={!showSystem && !showContacts}
                        onClick={() => {
                            setShowSystem(false);
                            setShowContacts(false);
                        }}
                        className={`flex w-full aspect-square flex-col items-center justify-center gap-2 rounded-2xl text-[10px] transition-colors hover:bg-white/10 ${!showSystem && !showContacts ? "bg-white/15 text-white" : ""}`}
                    >
                        <ChatBubbles size={23} />
                        <span>Tin nhắn</span>
                    </button>
                    <button
                        type="button"
                        aria-label="Danh bạ"
                        aria-pressed={showContacts}
                        onClick={() => {
                            setShowContacts(true);
                            setShowSystem(false);
                        }}
                        className={`mt-2 flex min-h-16 w-full flex-col items-center justify-center gap-2 rounded-2xl text-[10px] hover:bg-white/10 ${showContacts ? "bg-white/15 text-white" : ""}`}
                    >
                        <Users size={23} aria-hidden="true" />
                        <span>Danh bạ</span>
                    </button>
                    <div className="mt-auto flex w-full flex-col items-center">
                        <button
                            aria-label="Hệ thống"
                            aria-pressed={showSystem}
                            onClick={() => {
                                setShowSystem(!showSystem);
                                setShowContacts(false);
                            }}
                            className={`flex w-full flex-col items-center gap-2 rounded-2xl py-3 text-[10px] hover:bg-white/10 ${showSystem ? "bg-white/15 text-white" : ""}`}
                        >
                            <Options size={23} />
                            Hệ thống
                        </button>
                        <ThemeSwitcher value={theme} onChange={setThemePreference} />
                    </div>
                </nav>
                <div
                    className="conversation-frame relative isolate flex min-w-0 flex-1 overflow-hidden rounded-xl bg-[var(--surface)]"
                >
                    <ConversationBackground wallpaper={wallpaper} />
                    <section
                        aria-label="Danh sách hội thoại"
                        className="conversation-sidebar flex min-h-0 w-[320px] shrink-0 flex-col bg-[var(--surface)] p-3 max-[1250px]:w-[280px] max-[1100px]:w-[250px]"
                    >
                        <div className="sr-only">
                            <h2 className="text-base font-bold tracking-[-0.5px]">
                                Tin nhắn
                            </h2>
                            <span className="rounded-full bg-[var(--selected)] px-2 py-1 text-[9px] text-[var(--ink-muted)]">
                                {connection?.phase === "connected"
                                    ? "Zalo đã kết nối"
                                    : "Chưa kết nối"}
                            </span>
                        </div>
                        <GlassSearch
                            label="Tìm hội thoại"
                            placeholder="Tìm hội thoại…"
                            query={query}
                            tint={0.2}
                            optics={inboxSearchOptics}
                            onQueryChange={setQuery}
                            className="mb-1 w-full shrink-0"
                        />
                        <div className="mb-1 flex shrink-0 items-center gap-1.5 py-1.5">
                            <PlatformFilters
                                value={filter}
                                onChange={(value) => {
                                    setFilter(value);
                                    setShowSystem(false);
                                    setShowContacts(false);
                                }}
                            />
                            <GlassDropdownMenu>
                                <GlassButtonGroup
                                    aria-label="Điều khiển hộp thư"
                                    material="clear"
                                    shadow={false}
                                    tint={0.2}
                                    className={`h-10 w-10 justify-center ${unreadOnly ? "bg-[var(--selected)] text-[var(--brand)]" : ""}`}
                                >
                                    <GlassDropdownMenuTrigger asChild ref={inboxOptionsButton}>
                                        <GlassButtonGroupItem
                                            className="inbox-glass-button relative px-0!"
                                            aria-label={unreadOnly ? "Tùy chọn hộp thư, đang lọc chưa đọc" : "Tùy chọn hộp thư"}
                                            title="Tùy chọn hộp thư"
                                        >
                                            <Options size={18} aria-hidden="true" />
                                            {unreadOnly && <span aria-hidden="true" className="absolute top-1 right-1 size-1.5 rounded-full bg-current" />}
                                        </GlassButtonGroupItem>
                                    </GlassDropdownMenuTrigger>
                                </GlassButtonGroup>
                                {/* Keep the portalled Messenger dialogs mounted when their menu closes. */}
                                <GlassDropdownMenuContent align="end" keepMounted>
                                    <MenuCheckboxItem
                                        value="unread-only"
                                        data-glass-item=""
                                        aria-label="Chỉ hiện chưa đọc"
                                        checked={unreadOnly}
                                        closeOnSelect
                                        onCheckedChange={setUnreadOnly}
                                        className="relative flex h-10 cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 font-medium whitespace-nowrap outline-none select-none transition-colors duration-100 data-[highlighted]:bg-current/10"
                                    >
                                        <MessageCircle size={16} aria-hidden="true" />
                                        <span>Chưa đọc</span>
                                        {unreadOnly && <Check className="ml-auto" aria-hidden="true" />}
                                    </MenuCheckboxItem>
                                    {isTauri() && (["pending", "spam", "archived"] as const).map((folder) => (
                                        <MessengerMailbox
                                            key={`${folder}:${messenger?.phase}`}
                                            folder={folder}
                                            connected={messenger?.phase === "connected"}
                                            onClose={() => inboxOptionsButton.current?.focus()}
                                        />
                                    ))}
                                </GlassDropdownMenuContent>
                            </GlassDropdownMenu>
                        </div>
                        <GlassTabs
                            data-inbox-scroll
                            aria-label="Hội thoại"
                            orientation="vertical"
                            value={list.find((item) => item.id === current?.id)?.id ?? null}
                            onValueChange={selectConversation}
                            highlightClassName="bg-[color-mix(in_srgb,var(--selected)_60%,transparent)]"
                            options={list.map((conversation) => ({
                                value: conversation.id,
                                label: <ConversationRowContent conversation={conversation} selected={current?.id === conversation.id} />,
                                accessory: <ConversationPin title={conversation.title} pinned={pinned.includes(conversation.id)} onPin={() => togglePin(conversation.id)} />,
                            }))}
                            className="inbox-scroll min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain"
                            onScroll={(event) => {
                                const node = event.currentTarget;
                                if (
                                    snapshot?.conversationNext &&
                                    node.scrollHeight - node.scrollTop - node.clientHeight < 160
                                )
                                    void loadMoreInbox();
                            }}
                        >
                            {snapshot?.conversationNext ? (
                                <div className="px-2 py-3">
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
                        </GlassTabs>
                    </section>
                    <div className="relative flex min-w-0 flex-1 flex-col">
                        {showContacts ? (
                            <ContactsPane
                                connected={connection?.phase === "connected"}
                                messengerConnected={messenger?.phase === "connected"}
                                onOpen={(value) => {
                                    setOpenedContact(value);
                                    setFilter("all");
                                    setQuery("");
                                    setUnreadOnly(false);
                                    select(value.conversation.id);
                                    setShowContacts(false);
                                    setShowSystem(false);
                                    void api
                                        .snapshot(inboxPages)
                                        .then(value => setSnapshot(current => retainSnapshot(current, value)))
                                        .catch(() => { });
                                }}
                            />
                        ) : showSystem ? (
                            <section className="min-h-0 flex-1 overflow-auto p-2">
                                <span className="flex gap-2 mt-2">
                                    <Options size={30} className="mb-5 text-[var(--brand)]" />
                                    <h1 className="text-2xl font-semibold">Hệ thống</h1>
                                </span>
                                <section aria-label="Kết nối tài khoản" className="">
                                    <h2 className="text-lg font-bold">Kết nối tài khoản</h2>
                                    <p className="mt-1 text-sm text-[var(--ink-muted)]">
                                        Quản lý các tài khoản của bạn trong một hộp thư.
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
                                </details>
                            </section>
                        ) : current ? (
                            <ConversationPane
                                key={current.id}
                                conversation={current}
                                quickEmoji={messengerTheme?.quickEmoji}
                                quickEmojiImage={messengerTheme?.quickImage}
                                themeStyle={conversationTheme}
                                canSend={
                                    !current.fixture &&
                                    (openedContact?.conversation.id !== current.id ||
                                        openedContact.accountActive) &&
                                    (current.platform === "zalo"
                                        ? connection?.phase === "connected"
                                        : messenger?.phase === "connected")
                                }
                                onError={onError}
                                infoOpen={infoOpen}
                                onToggleInfo={toggleInfo}
                            />
                        ) : query || filter !== "all" ? (
                            <section className="flex min-w-0 flex-1 flex-col items-center justify-center px-10 text-center">
                                <Search size={32} className="mb-5 text-[var(--ink-subtle)]" />
                                <h1 className="text-xl font-semibold">
                                    Không có hội thoại phù hợp
                                </h1>
                                <p className="mt-3 max-w-xs text-xs leading-6 text-[var(--ink-muted)]">
                                    Thử đổi từ khóa hoặc nền tảng để tìm cuộc trò chuyện của bạn.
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
                                    Đăng nhập Messenger hoặc Zalo để nhận và trả lời tin nhắn của
                                    bạn.
                                </p>
                                <button
                                    onClick={() => {
                                        setShowSystem(true);
                                        setFilter("all");
                                        setQuery("");
                                    }}
                                    className="mt-6 rounded-[12px] bg-[var(--brand)] px-5 py-3 text-xs font-bold text-[var(--on-brand)]"
                                >
                                    Đăng nhập tài khoản
                                </button>
                            </section>
                        )}
                        {error ? (
                            <div
                                className={`absolute right-4 left-4 z-30 ml-auto flex max-h-[40%] max-w-sm items-start gap-2 overflow-y-auto rounded-xl border border-[var(--divider)] bg-[var(--surface-raised)] p-2 text-[var(--ink)] shadow-xl ${current && !showSystem && !showContacts ? "bottom-24" : "bottom-4"}`}
                            >
                                <AlertCircle size={18} aria-hidden="true" className="mt-3 ml-2 text-[var(--danger)]" />
                                <p role="alert" className="min-w-0 flex-1 py-2.5 text-sm leading-5 wrap-anywhere">
                                    {error}
                                </p>
                                <button
                                    type="button"
                                    aria-label="Đóng thông báo lỗi"
                                    onClick={() => setError("")}
                                    className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] focus-visible:-outline-offset-2"
                                >
                                    <X size={16} aria-hidden="true" />
                                </button>
                            </div>
                        ) : null}
                    </div>
                </div>
                {current && !showSystem && !showContacts && infoOpen ? (
                    <ConversationInfo
                        key={current.id}
                        conversation={current}
                        onClose={closeInfo}
                    />
                ) : null}
            </div>
        </main>
    );
}
