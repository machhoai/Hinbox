import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  contactsApi,
  type ContactAccount,
  type ContactPage,
  type OpenContact,
  type RequestDirection,
  type RequestList,
} from "../contacts-api";
import { watchDatabase } from "../database-updates";
import { retainData } from "../poll-data";
import { errorText } from "../api";
import { Avatar } from "./DesignSystem";
import { ZaloPhoneLookup } from "./ZaloPhoneLookup";
import { ZaloFriendConfirmation } from "./ZaloFriendConfirmation";
import { useZaloFriendAction } from "./useZaloFriendAction";

const button =
  "min-h-11 rounded-xl bg-[var(--selected)] px-4 py-2 text-sm font-semibold hover:bg-[var(--brand-soft)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] disabled:opacity-40";
type DirectoryPlatform = "zalo" | "messenger";

export function ContactsPane({
  connected,
  messengerConnected = false,
  onOpen,
}: {
  connected: boolean;
  messengerConnected?: boolean;
  onOpen: (value: OpenContact) => void;
}) {
  const [accounts, setAccounts] = useState<ContactAccount[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [platform, setPlatform] = useState<DirectoryPlatform>("zalo");
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const stop = watchDatabase(async () => {
      try {
        const result = await contactsApi.accounts();
        if (alive) {
          setAccounts((current) => retainData(current, result));
          setError("");
        }
      } catch (e) {
        if (alive) setError(errorText(e));
        throw e;
      } finally {
        if (alive) setLoaded(true);
      }
    });
    return () => {
      alive = false;
      stop();
    };
  }, []);

  return (
    <section aria-label="Danh bạ" className="flex min-h-0 flex-1 flex-col p-5">
      <h1 className="text-xl font-semibold">Danh bạ</h1>
      <div
        role="tablist"
        aria-label="Nền tảng danh bạ"
        className="mt-4 flex gap-2 border-b border-[var(--glass-border)] pb-3"
      >
        {(["zalo", "messenger"] as const).map((id) => (
          <button
            key={id}
            id={`directory-tab-${id}`}
            role="tab"
            type="button"
            aria-selected={platform === id}
            aria-controls={`directory-panel-${id}`}
            tabIndex={platform === id ? 0 : -1}
            className={`${button} aria-selected:bg-[var(--brand-soft)] aria-selected:text-[var(--brand)]`}
            onClick={() => setPlatform(id)}
            onKeyDown={(event) => {
              let next: DirectoryPlatform;
              if (event.key === "Home") next = "zalo";
              else if (event.key === "End") next = "messenger";
              else if (event.key === "ArrowLeft" || event.key === "ArrowRight")
                next = id === "zalo" ? "messenger" : "zalo";
              else return;
              event.preventDefault();
              setPlatform(next);
              document.getElementById(`directory-tab-${next}`)?.focus();
            }}
          >
            {id === "zalo" ? "Zalo" : "Messenger"}
          </button>
        ))}
      </div>
      <PlatformContacts
        key={platform}
        platform={platform}
        accounts={accounts.filter((account) => account.platform === platform)}
        connected={platform === "zalo" ? connected : messengerConnected}
        loaded={loaded}
        error={error}
        onOpen={onOpen}
      />
    </section>
  );
}

function PlatformContacts({
  platform,
  accounts,
  connected,
  loaded,
  error,
  onOpen,
}: {
  platform: DirectoryPlatform;
  accounts: ContactAccount[];
  connected: boolean;
  loaded: boolean;
  error: string;
  onOpen: (value: OpenContact) => void;
}) {
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<"friends" | "phone" | RequestDirection>(
    "friends",
  );
  const label = platform === "zalo" ? "Zalo" : "Messenger";
  const account =
    accounts.find((a) => a.id === selected) ??
    accounts.find((a) => a.active) ??
    accounts[0];
  const views = [
    ["friends", "Bạn bè"],
    ["incoming", "Đã nhận"],
    ["outgoing", "Đã gửi"],
  ] as const;

  return (
    <div
      role="tabpanel"
      id={`directory-panel-${platform}`}
      aria-labelledby={`directory-tab-${platform}`}
      className="flex min-h-0 flex-1 flex-col"
    >
      <p className="mt-3 text-sm text-[var(--ink-muted)]">
        {platform === "zalo"
          ? "Bạn bè và lời mời kết bạn Zalo của bạn."
          : "Bạn bè và lời mời kết bạn Facebook của tài khoản Messenger."}
      </p>
      {!isTauri() && (
        <p role="status" className="mt-5">
          Mở ứng dụng desktop để xem danh bạ.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {accounts.length ? (
        <label className="mt-4 text-sm">
          Tài khoản {label}
          <select
            aria-label="Tài khoản danh bạ"
            value={account?.id ?? ""}
            onChange={(e) => setSelected(e.target.value)}
            className="ml-3 min-h-11 max-w-full rounded-xl bg-[var(--selected)] px-3 text-[var(--ink)]"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.displayName || `Tài khoản ${label}`}
                {!a.active ? " — đã lưu" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : loaded && !error ? (
        <p role="status" className="mt-5 text-sm text-[var(--ink-muted)]">
          Đăng nhập {label} trong Hệ thống để đồng bộ danh bạ.
        </p>
      ) : isTauri() && !error ? (
        <p role="status" className="mt-5">
          Đang tải tài khoản…
        </p>
      ) : null}
      {account && (
        <>
          <div
            role="group"
            aria-label={`Mục danh bạ ${label}`}
            className="mt-4 flex flex-wrap gap-2"
          >
            {views.map(([id, text]) => (
              <button
                key={id}
                className={`${button} aria-pressed:bg-[var(--brand-soft)] aria-pressed:text-[var(--brand)]`}
                aria-pressed={view === id}
                onClick={() => setView(id)}
              >
                {text}
              </button>
            ))}
            {platform === "zalo" && (
              <button
                className={`${button} aria-pressed:bg-[var(--brand-soft)] aria-pressed:text-[var(--brand)]`}
                aria-pressed={view === "phone"}
                onClick={() => setView("phone")}
              >
                Tra số điện thoại
              </button>
            )}
          </div>
          {view === "friends" ? (
            <ContactList
              key={account.id}
              account={account}
              connected={connected && account.active}
              onOpen={onOpen}
            />
          ) : view === "phone" ? (
            <ZaloPhoneLookup
              key={account.id}
              accountId={account.id}
              connected={connected && account.active}
              buttonClass={button}
              onOpen={onOpen}
            />
          ) : (
            <FriendRequestList
              key={`${account.id}/${view}`}
              accountId={account.id}
              platform={platform}
              connected={connected && account.active}
              direction={view}
              onOpen={onOpen}
            />
          )}
        </>
      )}
    </div>
  );
}

function requestDate(time: number | null) {
  // The SDK exposes an untyped Unix value. Only display plausible dates.
  if (!time || time < 1_000_000_000) return null;
  const ms = time < 10_000_000_000 ? time * 1000 : time;
  return ms <= Date.now() + 86_400_000
    ? new Date(ms).toLocaleString("vi-VN")
    : null;
}

function FriendRequestList({
  accountId,
  platform,
  connected,
  direction,
  onOpen,
}: {
  accountId: string;
  platform: DirectoryPlatform;
  connected: boolean;
  direction: RequestDirection;
  onOpen: (value: OpenContact) => void;
}) {
  const label = platform === "zalo" ? "Zalo" : "Messenger";
  const [list, setList] = useState<RequestList | null>(null);
  const [readError, setReadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const friendAction = useZaloFriendAction(accountId);
  const [confirmation, setConfirmation] = useState<{
    action: "accept" | "reject" | "undo";
    contactId: string;
  } | null>(null);
  const lifetime = useRef<AbortController | null>(null);
  const action = useRef(false);
  const syncing = list?.syncState === "queued" || list?.syncState === "syncing";
  const heading =
    direction === "incoming" ? "Lời mời đã nhận" : "Lời mời đã gửi";

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let alive = true;
    const stop = watchDatabase(async () => {
      try {
        const data = await contactsApi.requests(accountId, direction);
        if (alive) {
          setList((current) => retainData(current, data));
          setReadError("");
        }
        return data.syncState === "queued" || data.syncState === "syncing";
      } catch (error) {
        if (alive) setReadError(errorText(error));
        throw error;
      }
    });
    return () => {
      alive = false;
      stop();
    };
  }, [accountId, direction, revision]);

  async function run(contactId?: string) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || action.current) return;
    action.current = true;
    setBusy(true);
    setActionError("");
    try {
      if (contactId) {
        const value = await contactsApi.open(contactId);
        if (!signal.aborted) onOpen(value);
      } else {
        await contactsApi.refreshRequests(accountId, direction);
        if (!signal.aborted) setRevision((n) => n + 1);
      }
    } catch (error) {
      if (!signal.aborted) setActionError(errorText(error));
    } finally {
      action.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <section
      aria-label={heading}
      className="mt-4 flex min-h-0 flex-1 flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{heading}</h2>
        <button
          className={button}
          disabled={!connected || syncing || busy}
          onClick={() => void run()}
        >
          {syncing ? "Đang tải lời mời…" : "Làm mới lời mời"}
        </button>
      </div>
      <div role="status" className="text-sm text-[var(--ink-muted)]">
        {platform === "zalo" &&
          direction === "incoming" &&
          list?.lastSuccess != null && (
            <p>Zalo có thể chỉ cung cấp một phần lời mời đã nhận.</p>
          )}
        {!connected && <p>Kết nối tài khoản này để tải lời mời từ {label}.</p>}
        {list?.lastSuccess != null && (
          <p>
            Lần cập nhật gần nhất{" "}
            {new Date(list.lastSuccess * 1000).toLocaleString("vi-VN")}
          </p>
        )}
        {list?.syncState === "failed" && (
          <p>
            Chưa cập nhật được lời mời từ {label}. Dữ liệu đã lưu vẫn có thể
            xem.
          </p>
        )}
        {list?.syncState === "idle" && <p>Chưa có dữ liệu lời mời đã lưu.</p>}
        {list?.syncState === "ready" && list.requests.length === 0 && (
          <p>{label} chưa trả về lời mời nào trong lần tải gần nhất.</p>
        )}
        {!list && !readError && <p>Đang đọc dữ liệu đã lưu…</p>}
      </div>
      {list?.lastSuccess != null && (
        <p className="text-xs text-[var(--ink-muted)]">
          {list.requests.length}{" "}
          {direction === "incoming" ? "lời mời đã nhận" : "lời mời đã gửi"}{" "}
          trong dữ liệu đã lưu
        </p>
      )}
      {friendAction.status && (
        <p role="status" className="text-sm text-[var(--ink-muted)]">
          {friendAction.status}
        </p>
      )}
      {(readError || actionError || friendAction.error) && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {readError || actionError || friendAction.error}
        </p>
      )}
      {list && list.requests.length > 0 && (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {list.requests.map((request) => {
            const date = requestDate(request.sourceTime);
            return (
              <li key={request.contactId}>
                <button
                  disabled={busy}
                  onClick={() => void run(request.contactId)}
                  className="flex min-h-16 w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-[var(--selected)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] disabled:cursor-default"
                >
                  <Avatar
                    name={request.name}
                    platform={platform}
                    size="small"
                    contactId={request.contactId}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {request.name}
                    </span>
                    {request.message && (
                      <span className="block whitespace-pre-wrap break-words text-sm">
                        {request.message}
                      </span>
                    )}
                    {date && (
                      <span className="block text-xs text-[var(--ink-muted)]">
                        {date}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs text-[var(--brand)]">
                    Mở chat
                  </span>
                </button>
                {platform === "zalo" && (
                  <div className="flex flex-wrap gap-2 px-3 pb-2">
                    {direction === "incoming" ? (
                      <>
                        <button
                          className={button}
                          disabled={
                            !connected || friendAction.busy || syncing || busy
                          }
                          onClick={() =>
                            setConfirmation({
                              action: "accept",
                              contactId: request.contactId,
                            })
                          }
                        >
                          Chấp nhận
                        </button>
                        <button
                          className={button}
                          disabled={
                            !connected || friendAction.busy || syncing || busy
                          }
                          onClick={() =>
                            setConfirmation({
                              action: "reject",
                              contactId: request.contactId,
                            })
                          }
                        >
                          Từ chối
                        </button>
                      </>
                    ) : (
                      <button
                        className={button}
                        disabled={
                          !connected || friendAction.busy || syncing || busy
                        }
                        onClick={() =>
                          setConfirmation({
                            action: "undo",
                            contactId: request.contactId,
                          })
                        }
                      >
                        Thu hồi
                      </button>
                    )}
                  </div>
                )}
                {confirmation?.contactId === request.contactId && (
                  <ZaloFriendConfirmation
                    key={confirmation.action}
                    action={confirmation.action}
                    name={request.name}
                    buttonClass={button}
                    disabled={
                      !connected || friendAction.busy || syncing || busy
                    }
                    onCancel={() => setConfirmation(null)}
                    onConfirm={() => {
                      setConfirmation(null);
                      void friendAction.submit(confirmation, request.name);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ContactList({
  account,
  connected,
  onOpen,
}: {
  account: ContactAccount;
  connected: boolean;
  onOpen: (value: OpenContact) => void;
}) {
  const label = account.platform === "zalo" ? "Zalo" : "Messenger";
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    page: ContactPage;
  } | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [opening, setOpening] = useState("");
  const [revision, setRevision] = useState(0);
  const openLock = useRef(false);
  const refreshLock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const key = `${account.id}/${query}/${offset}`;
  const page = result?.key === key ? result.page : null;
  const syncing = page?.syncState === "queued" || page?.syncState === "syncing";
  useEffect(() => {
    let alive = true;
    const stop = watchDatabase(async () => {
      try {
        const data = await contactsApi.page(account.id, query, offset);
        if (alive) {
          if (offset > 0 && offset >= data.total) {
            setOffset(0);
            return;
          }
          setResult((current) => retainData(current, { key, page: data }));
          setError("");
        }
        return data.syncState === "queued" || data.syncState === "syncing";
      } catch (e) {
        if (alive) setError(errorText(e));
        throw e;
      }
    });
    return () => {
      alive = false;
      stop();
    };
  }, [account.id, query, offset, key, revision]);
  async function refresh() {
    if (refreshLock.current || syncing || !connected) return;
    refreshLock.current = true;
    setRefreshing(true);
    setError("");
    try {
      await contactsApi.refresh(account.id);
      if (mounted.current) {
        setOffset(0);
        setRevision((n) => n + 1);
      }
    } catch (e) {
      if (mounted.current) setError(errorText(e));
    } finally {
      refreshLock.current = false;
      if (mounted.current) setRefreshing(false);
    }
  }
  async function open(id: string) {
    if (openLock.current) return;
    openLock.current = true;
    setOpening(id);
    setError("");
    try {
      const value = await contactsApi.open(id);
      if (mounted.current) onOpen(value);
    } catch (e) {
      if (mounted.current) setError(errorText(e));
    } finally {
      openLock.current = false;
      if (mounted.current) setOpening("");
    }
  }
  return (
    <>
      {account.platform === "messenger" && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">
          Danh sách gồm các hồ sơ Facebook đọc được và đã lưu. Nguồn có thể
          thiếu tài khoản bị hạn chế hoặc vô hiệu hóa; hồ sơ đã lưu có thể chưa
          phản ánh quan hệ hiện tại.
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="min-w-0 flex-1 text-sm">
          <span className="sr-only">Tìm bạn trong danh bạ</span>
          <input
            aria-label="Tìm bạn trong danh bạ"
            placeholder="Tìm theo tên…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOffset(0);
            }}
            maxLength={250}
            className="min-h-11 w-full rounded-xl bg-[var(--selected)] px-4 outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
          />
        </label>
        <button
          className={button}
          disabled={!connected || syncing || refreshing}
          onClick={() => void refresh()}
        >
          {syncing || refreshing ? "Đang đồng bộ…" : "Làm mới danh bạ"}
        </button>
      </div>
      <div
        role="status"
        aria-live="polite"
        className="mt-3 text-sm text-[var(--ink-muted)]"
      >
        {!connected
          ? "Đang xem danh bạ đã lưu. Kết nối tài khoản này để làm mới."
          : syncing
            ? `Đang lấy danh bạ từ ${label}. Danh sách đã lưu vẫn được giữ.`
            : null}
        {page?.lastSuccess != null ? (
          <p>
            Lần đồng bộ gần nhất:{" "}
            {new Date(page.lastSuccess * 1000).toLocaleString("vi-VN")}
          </p>
        ) : null}
        {page?.syncState === "failed" ? (
          <p>
            Chưa cập nhật được danh bạ. Danh sách đã lưu vẫn được giữ; hãy kết
            nối rồi thử làm mới.
          </p>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}
      {!page && !error ? (
        <p role="status" className="mt-5 text-sm">
          Đang tải danh bạ…
        </p>
      ) : null}
      {page ? (
        <>
          <p className="mt-3 text-xs text-[var(--ink-muted)]">
            {page.total}{" "}
            {query
              ? "kết quả trong danh bạ đã lưu"
              : "bạn bè trong danh bạ đã lưu"}
          </p>
          {page.contacts.length ? (
            <ul
              aria-label={`Bạn bè ${label}`}
              className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto"
            >
              {page.contacts.map((contact) => (
                <li key={contact.id}>
                  <button
                    disabled={!!opening}
                    onClick={() => void open(contact.id)}
                    className="flex min-h-16 w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-[var(--selected)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] disabled:opacity-50"
                  >
                    <Avatar
                      name={contact.name}
                      platform={account.platform}
                      size="small"
                      contactId={contact.id}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">
                        {contact.name}
                      </span>
                      {contact.profileName &&
                      contact.profileName !== contact.name ? (
                        <span className="block truncate text-xs text-[var(--ink-muted)]">
                          {contact.profileName}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 text-xs text-[var(--brand)]">
                      {opening === contact.id ? "Đang mở…" : "Mở chat"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {!page.contacts.length ? (
            <p className="grid min-h-0 flex-1 place-items-center px-4 py-8 text-center text-sm text-[var(--ink-muted)]">
              {query
                ? "Không tìm thấy bạn phù hợp."
                : page.lastSuccess != null
                  ? "Danh bạ hiện chưa có bạn bè."
                  : "Chưa có danh bạ đã lưu. Kết nối tài khoản rồi làm mới để tải bạn bè."}
            </p>
          ) : null}
          {offset > 0 || page.next !== null ? (
            <div className="mt-3 flex items-center justify-between gap-3">
              <button
                className={button}
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 50))}
              >
                Trang trước
              </button>
              <span className="text-sm">
                Trang {Math.floor(offset / 50) + 1}
              </span>
              <button
                className={button}
                disabled={page.next === null}
                onClick={() => {
                  if (page.next !== null) setOffset(page.next);
                }}
              >
                Trang sau
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}
