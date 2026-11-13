import { useEffect, useId, useRef, useState } from "react";
import { errorText } from "../api";
import {
  contactsApi,
  type OpenContact,
  type PhoneLookup,
} from "../contacts-api";
import { Avatar } from "./DesignSystem";
import { ZaloFriendConfirmation } from "./ZaloFriendConfirmation";
import { useZaloFriendAction } from "./useZaloFriendAction";

const feedback = {
  unavailable: "Zalo chưa cung cấp kết quả tra cứu cho số này.",
  offline: "Kết nối Zalo để tra cứu.",
  session_expired: "Phiên Zalo đã hết hạn. Kết nối lại trong Hệ thống.",
  rate_limited: "Zalo đang giới hạn tra cứu. Hãy thử lại sau.",
  timeout: "Zalo chưa phản hồi. Hãy thử lại.",
  busy: "Một lượt tra cứu đang chạy. Hãy thử lại sau.",
};

export function ZaloPhoneLookup({
  accountId,
  connected,
  buttonClass,
  onOpen,
}: {
  accountId: string;
  connected: boolean;
  buttonClass: string;
  onOpen: (value: OpenContact) => void;
}) {
  const field = useId();
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<Extract<
    PhoneLookup,
    { status: "found" }
  > | null>(null);
  const [error, setError] = useState("");
  const [confirmSend, setConfirmSend] = useState(false);
  const friendAction = useZaloFriendAction(accountId);
  const [busy, setBusy] = useState<"lookup" | "open" | null>(null);
  const pending = useRef(false);
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  async function run(action: "lookup" | "open") {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || pending.current) return;
    if (action === "lookup" && (!connected || !phone.trim())) return;
    if (action === "open" && !result) return;
    pending.current = true;
    setBusy(action);
    setError("");
    try {
      if (action === "open" && result) {
        const opened = await contactsApi.openPhoneChat(result.lookupId);
        if (!signal.aborted) onOpen(opened);
      } else {
        setConfirmSend(false);
        setResult(null);
        const next = await contactsApi.lookupPhone(accountId, phone);
        if (signal.aborted) return;
        if (next.status === "found") setResult(next);
        else setError(feedback[next.status]);
      }
    } catch (error) {
      if (!signal.aborted) setError(errorText(error));
    } finally {
      pending.current = false;
      if (!signal.aborted) setBusy(null);
    }
  }

  return (
    <div className="mt-4 min-h-0 overflow-auto pb-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run("lookup");
        }}
      >
        <label htmlFor={field} className="block text-sm font-semibold">
          Số điện thoại Zalo
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            id={field}
            type="tel"
            autoComplete="off"
            maxLength={64}
            value={phone}
            disabled={busy !== null || friendAction.busy}
            onChange={(event) => {
              setPhone(event.target.value);
              setResult(null);
              setError("");
              setConfirmSend(false);
            }}
            className="min-h-11 min-w-0 flex-1 rounded-xl bg-[var(--selected)] px-3 text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
          />
          <button
            className={buttonClass}
            disabled={
              !connected || busy !== null || friendAction.busy || !phone.trim()
            }
          >
            {busy === "lookup" ? "Đang tra cứu…" : "Tra cứu"}
          </button>
        </div>
      </form>
      {!connected && (
        <p role="status" className="mt-2 text-sm text-[var(--ink-muted)]">
          {feedback.offline}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {result && (
        <div className="mt-4 rounded-xl bg-[var(--selected)] p-3">
          <div className="flex flex-wrap items-center gap-3">
            <Avatar
              name={result.name || "Người dùng Zalo"}
              platform="zalo"
              lookupId={result.avatarAvailable ? result.lookupId : undefined}
            />
            <div className="min-w-0 flex-1 break-words" role="status">
              <p className="font-semibold">
                {result.name || "Người dùng Zalo"}
              </p>
              <p className="text-sm text-[var(--ink-muted)]">
                ID Zalo {result.sourceId}
              </p>
            </div>
            <button
              type="button"
              className={buttonClass}
              disabled={busy !== null}
              onClick={() => void run("open")}
            >
              {busy === "open" ? "Đang mở…" : "Mở chat"}
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={
                !connected || busy !== null || friendAction.busy || confirmSend
              }
              onClick={() => setConfirmSend(true)}
            >
              Gửi lời mời
            </button>
          </div>
          {confirmSend && (
            <ZaloFriendConfirmation
              action="send"
              name={result.name || "Người dùng Zalo"}
              buttonClass={buttonClass}
              disabled={!connected || busy !== null || friendAction.busy}
              onCancel={() => setConfirmSend(false)}
              onConfirm={(message) => {
                setConfirmSend(false);
                void friendAction.submit(
                  { action: "send", lookupId: result.lookupId, message },
                  result.name || "Người dùng Zalo",
                );
              }}
            />
          )}
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Zalo có thể giới hạn gửi tin theo quyền riêng tư của người nhận.
          </p>
        </div>
      )}
      {friendAction.status && (
        <p role="status" className="mt-2 text-sm text-[var(--ink-muted)]">
          {friendAction.status}
        </p>
      )}
      {friendAction.error && (
        <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
          {friendAction.error}
        </p>
      )}
    </div>
  );
}
