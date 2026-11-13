import { useEffect, useRef, useState } from "react";
import {
  contactsApi,
  type FriendAction,
  type FriendActionTarget,
} from "../contacts-api";
import { watchDatabase } from "../database-updates";
import { errorText } from "../api";

const feedback: Record<FriendAction["state"], string> = {
  queued: "Đang chờ xử lý…",
  sending: "Đang gửi yêu cầu tới Zalo…",
  not_dispatched:
    "Điều kiện thao tác chưa được Zalo xác nhận. Hãy làm mới danh sách hoặc tra cứu lại.",
  acknowledged:
    "Zalo đã phản hồi yêu cầu. Hinbox đang làm mới dữ liệu quan hệ.",
  unknown: "Kết quả chưa rõ. Hãy kiểm tra trong Zalo trước khi thực hiện lại.",
};

function pending(action: FriendAction | null) {
  return action?.state === "queued" || action?.state === "sending";
}

export function useZaloFriendAction(accountId: string) {
  const [result, setResult] = useState<FriendAction | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);
  const watching = pending(result) ? result?.id : undefined;
  useEffect(() => {
    if (!watching) return;
    let active = true;
    const stop = watchDatabase(async () => {
      try {
        const next = await contactsApi.friendAction(accountId, watching);
        if (active) {
          setResult(next);
          setError("");
        }
        return pending(next);
      } catch {
        if (active)
          setError("Chưa đọc được trạng thái. Hinbox sẽ kiểm tra lại.");
        return true;
      }
    });
    return () => {
      active = false;
      stop();
    };
  }, [accountId, watching]);

  async function submit(target: FriendActionTarget, peerName: string) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || inFlight.current || pending(result))
      return;
    inFlight.current = true;
    setSubmitting(true);
    setError("");
    setResult(null);
    setName(peerName);
    const id = crypto.randomUUID();
    try {
      const next = await contactsApi.queueFriendAction(accountId, id, target);
      if (!signal.aborted) setResult(next);
    } catch (error) {
      // The IPC response can be lost after SQLite accepts the action.
      const saved = await contactsApi
        .friendAction(accountId, id)
        .catch(() => null);
      if (!signal.aborted) {
        if (saved) setResult(saved);
        else setError(errorText(error));
      }
    } finally {
      inFlight.current = false;
      if (!signal.aborted) setSubmitting(false);
    }
  }

  return {
    busy: submitting || pending(result),
    status: result
      ? `${name} · ${feedback[result.state]}`
      : submitting
        ? "Đang xếp hàng…"
        : "",
    error,
    submit,
  };
}
