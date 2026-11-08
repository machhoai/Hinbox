import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  contactsApi,
  type ContactAccount,
  type ContactPage,
  type OpenContact,
} from "../contacts-api";
import { errorText } from "../api";
import { Avatar } from "./DesignSystem";

const button =
  "min-h-11 rounded-xl bg-[var(--selected)] px-4 py-2 text-sm font-semibold hover:bg-[var(--brand-soft)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] disabled:opacity-40";
export function ContactsPane({
  connected,
  onOpen,
}: {
  connected: boolean;
  onOpen: (value: OpenContact) => void;
}) {
  const [accounts, setAccounts] = useState<ContactAccount[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const result = await contactsApi.accounts();
        if (alive) {
          setAccounts(result);
          setError("");
        }
      } catch (e) {
        if (alive) setError(errorText(e));
      } finally {
        if (alive) {
          setLoaded(true);
          timer = setTimeout(() => void read(), 3000);
        }
      }
    }
    void read();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  const account =
    accounts.find((a) => a.id === selected) ??
    accounts.find((a) => a.active) ??
    accounts[0];
  return (
    <section
      aria-label="Danh bạ Zalo"
      className="flex min-h-0 flex-1 flex-col p-5"
    >
      <h1 className="text-xl font-semibold">Danh bạ Zalo</h1>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">
        Bạn bè của bạn, kể cả người chưa có cuộc trò chuyện.
      </p>
      {!isTauri() ? (
        <p role="status" className="mt-5">
          Mở ứng dụng desktop để xem danh bạ.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}
      {accounts.length ? (
        <label className="mt-4 text-sm">
          Tài khoản Zalo
          <select
            aria-label="Tài khoản danh bạ"
            value={account?.id ?? ""}
            onChange={(e) => setSelected(e.target.value)}
            className="ml-3 min-h-11 max-w-full rounded-xl bg-[var(--selected)] px-3 text-[var(--ink)]"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.displayName || "Tài khoản Zalo"}
                {!a.active ? " — đã lưu" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : loaded && !error ? (
        <p role="status" className="mt-5 text-sm text-[var(--ink-muted)]">
          Đăng nhập Zalo trong Hệ thống để đồng bộ danh bạ.
        </p>
      ) : isTauri() && !error ? (
        <p role="status" className="mt-5">
          Đang tải tài khoản…
        </p>
      ) : null}
      {account ? (
        <ContactList
          key={account.id}
          account={account}
          connected={connected && account.active}
          onOpen={onOpen}
        />
      ) : null}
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
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const data = await contactsApi.page(account.id, query, offset);
        if (alive) {
          if (offset > 0 && offset >= data.total) {
            setOffset(0);
            return;
          }
          setResult({ key, page: data });
          setError("");
        }
      } catch (e) {
        if (alive) setError(errorText(e));
      } finally {
        if (alive) timer = setTimeout(() => void read(), 2000);
      }
    }
    void read();
    return () => {
      alive = false;
      clearTimeout(timer);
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
            ? "Đang lấy danh bạ từ Zalo. Danh sách đã lưu vẫn được giữ."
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
              aria-label="Bạn bè Zalo"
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
                      platform="zalo"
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
                      {opening === contact.id ? "Đang mở…" : "Nhắn tin"}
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
                  : "Chưa có danh bạ đã lưu. Kết nối Zalo rồi làm mới để tải bạn bè."}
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
