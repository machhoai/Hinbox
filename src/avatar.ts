import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { equalData } from "./poll-data";
import { AvatarSchema } from "./contracts";
import type { z } from "zod";
type View = z.infer<typeof AvatarSchema>;
type Entry = { value?: View; time: number; pending?: Promise<View> };
const cache = new Map<string, Entry>();
const empty: View = { id: null, fileId: null, state: "unavailable" };

export async function loadAvatar(
  key: string,
  conversationId: string,
  messageId?: string,
  refresh = false,
  contactId?: string,
  lookupId?: string,
  readerKey?: string,
): Promise<View> {
  const old = cache.get(key);
  if (old?.pending) return old.pending;
  const waiting =
    old?.value &&
    (["pending", "fetching"].includes(old.value.state) ||
      old.value.group?.loading);
  if (
    !refresh &&
    old?.value &&
    Date.now() - old.time < (waiting ? 2000 : 60000)
  )
    return old.value;
  const entry: Entry = { value: old?.value, time: Date.now() };
  entry.pending = (
    lookupId
      ? invoke("get_zalo_phone_avatar", { version: 1, lookupId, refresh })
      : contactId
        ? invoke("get_contact_avatar", { version: 1, contactId, refresh })
        : invoke("get_avatar", {
            version: 1,
            conversationId,
            messageId: messageId ?? null,
            ...(readerKey ? { readerKey } : {}),
            refresh,
          })
  )
    .then((value) => AvatarSchema.parse(value))
    .catch(() => old?.value ?? empty)
    .then((value) => {
      entry.value = value;
      entry.time = Date.now();
      entry.pending = undefined;
      return value;
    });
  cache.set(key, entry);
  // Bound frontend memory independently of the durable account-scoped cache.
  if (cache.size > 1000)
    for (const [k, e] of cache) {
      if (!e.pending && k !== key) {
        cache.delete(k);
        break;
      }
    }
  return entry.pending;
}

export function useAvatar(
  conversationId?: string,
  messageId?: string,
  senderKey?: string,
  enabled = true,
  contactId?: string,
  lookupId?: string,
  readerKey?: string,
) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const key = lookupId
    ? `phone-lookup:${lookupId}`
    : contactId
      ? `contact:${contactId}`
      : conversationId
        ? `${conversationId}/${readerKey ? `reader:${readerKey}` : messageId ? (senderKey ?? messageId) : "conversation"}`
        : "";
  const [snapshot, setSnapshot] = useState<{ key: string; value: View }>({
    key: "",
    value: empty,
  });
  const snapshotRef = useRef(snapshot);
  const [failed, setFailed] = useState("");
  useEffect(() => {
    if (
      !enabled ||
      (!conversationId && !contactId && !lookupId) ||
      !isTauri() ||
      !element
    )
      return;
    let active = true,
      visible = false;
    const read = async () => {
      if (!visible || !active) return;
      const value = await loadAvatar(
        key,
        conversationId ?? "",
        messageId,
        false,
        contactId,
        lookupId,
        readerKey,
      );
      const next = { key, value };
      if (active && !equalData(snapshotRef.current, next)) {
        snapshotRef.current = next;
        setSnapshot(next);
      }
    };
    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              visible = entries.some((entry) => entry.isIntersecting);
              if (visible) void read();
            },
            { rootMargin: "80px" },
          )
        : null;
    if (observer && element) observer.observe(element);
    else {
      visible = true;
      void read();
    }
    const timer = setInterval(() => void read(), 2000);
    return () => {
      active = false;
      clearInterval(timer);
      observer?.disconnect();
    };
  }, [
    key,
    conversationId,
    messageId,
    enabled,
    element,
    contactId,
    lookupId,
    readerKey,
  ]);
  const file = snapshot.key === key ? snapshot.value.fileId : null;
  return {
    ref: setElement,
    fileId: file && failed !== file ? file : null,
    group: snapshot.key === key ? snapshot.value.group : undefined,
    hint:
      snapshot.key === key && !file
        ? avatarHint(snapshot.value.reason)
        : undefined,
    onError: () => {
      if (!file || (!conversationId && !contactId && !lookupId)) return;
      setFailed(file);
      void loadAvatar(
        key,
        conversationId ?? "",
        messageId,
        true,
        contactId,
        lookupId,
        readerKey,
      );
    },
  };
}

export function avatarHint(reason?: string | null) {
  if (reason === "no_photo") return "Ảnh đại diện chưa được nền tảng cung cấp.";
  if (reason === "missing_metadata" || reason === "invalid_identity")
    return "Chưa lấy được thông tin ảnh đại diện từ nền tảng.";
  if (reason) return "Chưa tải được ảnh đại diện. Ứng dụng sẽ thử lại.";
  return undefined;
}
