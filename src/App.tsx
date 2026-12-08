import { isTauri } from "@tauri-apps/api/core";
import { createMenuController, MenuCheckboxItem } from "@ui-sdk/react/menu";
import { SystemSettings } from "./components/SystemSettings";
import { MessengerMailbox } from "./components/MessengerMailbox";
import { listen } from "@tauri-apps/api/event";
import type { Connection } from "./contracts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { watchDatabase } from "./database-updates";
import { retainData, retainSnapshot } from "./poll-data";
import { AlertCircle, MessageCircle, Search, X, Options, Check } from "./icons";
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
import { WelcomePane } from "./components/WelcomePane";
import { ThemeSwitcher, ConversationPin, ConversationRowContent } from "./components/DesignSystem";
import { ConversationPane } from "./components/ConversationPane";
import { ConversationInfo } from "./components/ConversationInfo";
import { ConversationBackground } from "./components/ConversationBackground";
import { removeGroupWallpaper, useConversationWallpaper } from "./conversation-wallpaper";
import { ContactsPane } from "./components/ContactsPane";
import type { OpenContact } from "./contacts-api";
import { useDarkTheme, useThemePreference, setThemePreference } from "./theme";
import { useMessengerTheme } from "./messenger-theme";
import { useUI } from "./store";
import { api, errorText, type InboxSnapshot } from "./api";
import type { Conversation, MuteChoice } from "./contracts";
import { InboxNavigation } from "./components/InboxNavigation";
import { ConversationMenu, ConversationMenuButton, ConversationMenuRow } from "./components/ConversationMenu";
import { allConversations, conversationIds, favorites, isDuplicateGroupName, moveGroup, readGroups, useInboxPreference } from "./inbox-groups";

const inboxSearchOptics = { shadow: 0 };

export default function App() {
    const theme = useThemePreference();
    const darkTheme = useDarkTheme();
    const customWallpaper = useConversationWallpaper();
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
    const [snapshot, setSnapshot] = useState<InboxSnapshot | null>(null),
        [error, setError] = useState(""),
        [showSystem, setShowSystem] = useState(false),
        [infoOpen, setInfoOpen] = useState(false);
    const { selected, select, filter, setFilter, query, setQuery } = useUI();
    const [pinned, setPinned] = useInboxPreference("unified-inbox.pinned.v1", conversationIds);
    const [groups, setGroups] = useInboxPreference("unified-inbox.groups.v1", readGroups);
    const [inboxPage, setInboxPage] = useState(allConversations);
    const [menuId, setMenuId] = useState("");
    const [menuController] = useState(() => createMenuController<string>());
    const activeGroup = groups.find(group => group.id === inboxPage);
    const groupWallpaper = useConversationWallpaper(activeGroup?.id ?? null);
    const scoped = inboxPage !== allConversations;
    const included = activeGroup?.conversations ?? pinned;
    const snapshotIds = useMemo(() => [...new Set([...pinned, ...groups.flatMap(group => group.conversations)])], [pinned, groups]);
    const loadSnapshot = useCallback((pages: number) => (
        snapshotIds.length ? api.snapshot(pages, snapshotIds) : api.snapshot(pages)
    ), [snapshotIds]);
    const groupUnreadCounts = useMemo(() => {
        const unreadById = new Map(snapshot?.conversations.filter(row => !row.fixture).map(row => [row.id, row.unread]));
        return new Map(groups.map(group => [
            group.id,
            group.conversations.reduce((total, id) => total + (unreadById.get(id) ?? 0), 0),
        ]));
    }, [groups, snapshot?.conversations]);
    const pageName = inboxPage === favorites ? "Yêu thích" : activeGroup?.name ?? "Tin nhắn";

    const togglePin = (id: string) => setPinned(values =>
        values.includes(id) ? values.filter(value => value !== id) : [...values, id],
    );
    const pin = (id: string) => setPinned(values => values.includes(id) ? values : [...values, id]);
    function setMembership(id: string, groupId: string, member: boolean) {
        setGroups(values => values.map(group => {
            if (group.id !== groupId || group.conversations.includes(id) === member) return group;
            return {
                ...group,
                conversations: member
                    ? [...group.conversations, id]
                    : group.conversations.filter(value => value !== id),
            };
        }));
    }
    function navigate(page: string) {
        setShowContacts(page === "contacts");
        setShowSystem(page === "system");
        if (page !== "contacts" && page !== "system" && page !== inboxPage) {
            setInboxPage(page);
            setFilter("all");
            setQuery("");
            setUnreadOnly(false);
        }
    }
    function saveGroup(id: string | null, name: string, icon: string) {
        if (!name.trim() || isDuplicateGroupName(groups, name, id)) return;
        if (id) {
            setGroups(values => values.map(group => group.id === id ? { ...group, name, icon } : group));
        } else {
            const newId = `group-${crypto.randomUUID()}`;
            setGroups(values => [...values, { id: newId, name, icon, conversations: [] }]);
            navigate(newId);
        }
    }
    function removeGroup(id: string) {
        setGroups(values => values.filter(group => group.id !== id));
        if (inboxPage === id) navigate(allConversations);
        void removeGroupWallpaper(id).catch(error => onError(errorText(error)));
    }
    async function markConversation(conversation: Conversation, unread: boolean) {
        try {
            if (unread) await api.markUnreadLocal(conversation.id);
            else await api.markReadLocal(conversation.id);
            setSnapshot(current => current ? retainSnapshot(current, {
                ...current,
                conversations: current.conversations.map(row => row.id === conversation.id
                    ? { ...row, unread: unread ? row.unread : 0, markedUnread: unread }
                    : row),
            }) : current);
        } catch (e) {
            onError(errorText(e));
            throw e;
        }
    }
    async function changeConversationMute(conversation: Conversation, choice: MuteChoice) {
        try {
            const notificationMute = await api.setConversationMute(conversation.id, choice);
            setSnapshot(current => current ? retainSnapshot(current, {
                ...current,
                conversations: current.conversations.map(row => row.id === conversation.id
                    ? { ...row, notificationMute }
                    : row),
            }) : current);
        } catch (e) {
            onError(errorText(e));
            throw e;
        }
    }
    function selectConversation(id: string) {
        select(id);
        setShowSystem(false);
        setShowContacts(false);
        setOpenedContact(value => value?.conversation.id === id ? value : null);
    }
    const toggleInfo = useCallback(() => setInfoOpen(value => !value), []);
    const closeInfo = useCallback(() => setInfoOpen(false), []);
    const onError = useCallback((message: string) => setError(message), []);
    const focusSystemHeading = useCallback((heading: HTMLHeadingElement | null) => {
        heading?.focus();
    }, []);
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
            setInboxPage(allConversations);
            setUnreadOnly(false);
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
                const value = await loadSnapshot(inboxPages);
                if (active) setSnapshot(current => retainSnapshot(current, value));
            } catch (e) {
                if (active) setError(errorText(e));
                throw e;
            }
        });
        return () => { active = false; stop(); };
    }, [inboxPages, loadSnapshot]);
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
            const next = await loadSnapshot(inboxPages + 1);
            setInboxPages((n) => n + 1);
            setSnapshot(current => retainSnapshot(current, next));
        } catch (e) {
            onError(errorText(e));
        } finally {
            inboxLoadLock.current = false;
            setLoadingInbox(false);
        }
    }, [inboxPages, loadSnapshot, onError]);
    useEffect(() => {
        if (!query || scoped) {
            searchPageRequest.current = "";
            return;
        }
        if (!snapshot?.conversationNext) return;
        const key = `${query}\0${snapshot.conversationNext.updatedAt}\0${snapshot.conversationNext.id}`;
        if (searchPageRequest.current === key) return;
        searchPageRequest.current = key;
        void loadMoreInbox();
    }, [query, scoped, snapshot?.conversationNext, loadMoreInbox]);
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
    const includedIds = new Set(included);
    const pinnedIds = new Set(pinned);
    const supplementalIds = new Set(snapshot?.supplementalConversationIds);
    const matching = conversations.filter(
        (c) =>
            (scoped ? includedIds.has(c.id) : !supplementalIds.has(c.id) || pinnedIds.has(c.id)) &&
            (filter === "all" || filter === c.platform) &&
            [c.title, c.originalTitle].some(name =>
                name?.toLocaleLowerCase("vi").includes(query.toLocaleLowerCase("vi")),
            ),
    );
    const list = matching
        .filter((c) => !unreadOnly || c.unread > 0 || c.markedUnread)
        .sort(
            (a, b) =>
                Number(pinnedIds.has(b.id)) - Number(pinnedIds.has(a.id)) ||
                b.updatedAt - a.updatedAt,
        );
    const current =
        matching.find((c) => c.id === selected) ??
        (!scoped && openedContact?.conversation.id === selected
            ? openedContact.conversation
            : list[0]);
    const messengerId = current?.platform === "messenger" && !current.fixture ? current.id : null;
    const messengerTheme = useMessengerTheme(messengerId);
    const conversationTheme = !showSystem && !showContacts ? messengerTheme?.style : undefined;
    const customImage = groupWallpaper.image ?? customWallpaper.image;
    const wallpaper = showSystem || showContacts
        ? null
        : messengerTheme?.wallpaper[darkTheme ? "dark" : "light"] ??
            (groupWallpaper.loading ? undefined : customImage ? { image: customImage, custom: true } : null);
    useEffect(() => {
        if (current && selected === null) select(current.id);
    }, [current, selected, select]);
    return (
        <main className="flex h-dvh flex-col overflow-hidden bg-[var(--surface)] text-[var(--ink)]">
            <WindowTitleBar onError={onError} />
            <div
                style={conversationTheme}
                data-conversation-palette={conversationTheme?.["--messenger-tint-light"] ? "" : undefined}
                className="conversation-workspace relative flex min-h-0 flex-1 gap-2 bg-[var(--glass-rail)] pb-1 pr-1"
            >
                <InboxNavigation
                    page={showSystem ? "system" : showContacts ? "contacts" : inboxPage}
                    groups={groups}
                    unreadCounts={groupUnreadCounts}
                    onNavigate={navigate}
                    onAddConversation={(id, groupId) => setMembership(id, groupId, true)}
                    onPin={pin}
                    onSave={saveGroup}
                    onDelete={removeGroup}
                    onMove={(source, target) => setGroups(values => moveGroup(values, source, target))}
                    onError={onError}
                >
                    <ThemeSwitcher value={theme} onChange={setThemePreference} />
                </InboxNavigation>
                <div
                    className="conversation-frame relative isolate flex min-w-0 flex-1 overflow-hidden rounded-xl bg-[var(--surface)]"
                >
                    <ConversationBackground wallpaper={wallpaper} />
                    <section
                        aria-label="Danh sách hội thoại"
                        className={`conversation-sidebar min-h-0 w-[400px] shrink-0 flex-col bg-[var(--surface)] p-3 max-[1250px]:w-[350px] max-[1100px]:w-[320px] ${showSystem ? "hidden" : "flex"}`}
                    >
                        <div className={scoped ? "mb-2 min-w-0 shrink-0 px-1" : "sr-only"}>
                            <h2 className="truncate text-base font-bold tracking-tight" title={pageName}>
                                {pageName}
                            </h2>
                            {!scoped && <span>{connection?.phase === "connected" ? "Zalo đã kết nối" : "Chưa kết nối"}</span>}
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
                            animateRowHover
                            aria-label="Hội thoại"
                            orientation="vertical"
                            value={list.find((item) => item.id === current?.id)?.id ?? null}
                            onValueChange={selectConversation}
                            renderRow={(row, id) => <ConversationMenuRow row={row} id={id} controller={menuController} />}
                            highlightClassName="bg-[color-mix(in_srgb,var(--selected)_60%,transparent)]"
                            options={list.map((conversation) => ({
                                value: conversation.id,
                                label: <ConversationRowContent conversation={conversation} selected={current?.id === conversation.id} />,
                                accessory: <div className="flex flex-col gap-2">
                                    <ConversationPin title={conversation.title} pinned={pinnedIds.has(conversation.id)} onPin={() => togglePin(conversation.id)} />
                                    <ConversationMenuButton conversation={conversation} controller={menuController} />
                                </div>,
                            }))}
                            className="inbox-scroll  min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain"
                            onScroll={(event) => {
                                const node = event.currentTarget;
                                if (
                                    !scoped && snapshot?.conversationNext &&
                                    node.scrollHeight - node.scrollTop - node.clientHeight < 160
                                )
                                    void loadMoreInbox();
                            }}
                        >
                            {!scoped && snapshot?.conversationNext ? (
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
                                        : unreadOnly ? "Không có hội thoại chưa đọc."
                                            : scoped ? "Chưa có hội thoại trong trang này."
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
                                    setInboxPage(allConversations);
                                    setFilter("all");
                                    setQuery("");
                                    setUnreadOnly(false);
                                    select(value.conversation.id);
                                    setShowContacts(false);
                                    setShowSystem(false);
                                    void loadSnapshot(inboxPages)
                                        .then(value => setSnapshot(current => retainSnapshot(current, value)))
                                        .catch(() => { });
                                }}
                            />
                        ) : showSystem ? (
                            <SystemSettings
                                wallpaper={customWallpaper}
                                headingRef={focusSystemHeading}
                                zalo={connection}
                                messenger={messenger}
                                onZaloChange={connectionChanged}
                                onMessengerChange={messengerChanged}
                                onError={onError}
                            />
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
                        ) : scoped ? (
                            <section className="flex min-w-0 flex-1 flex-col items-center justify-center px-8 text-center">
                                <h1 className="text-xl font-semibold">{pageName}</h1>
                                <p className="mt-2 max-w-xs text-sm leading-relaxed text-[var(--ink-muted)]">
                                    {unreadOnly
                                        ? "Không có hội thoại chưa đọc."
                                        : inboxPage === favorites
                                            ? "Đánh dấu sao một hội thoại để xem ở đây."
                                            : "Kéo hội thoại vào biểu tượng nhóm hoặc chọn Đưa vào nhóm trong menu hội thoại."}
                                </p>
                            </section>
                        ) : (
                            <WelcomePane
                                onSignIn={() => {
                                    setShowSystem(true);
                                    setFilter("all");
                                    setQuery("");
                                }}
                            />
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
            <ConversationMenu
                controller={menuController}
                conversation={conversations.find(conversation => conversation.id === menuId)}
                groups={groups}
                pinned={pinnedIds.has(menuId)}
                onTarget={setMenuId}
                onPin={togglePin}
                onRead={markConversation}
                onMute={changeConversationMute}
                onMembership={setMembership}
            />
        </main>
    );
}
