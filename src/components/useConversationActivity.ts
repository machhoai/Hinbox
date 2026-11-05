import { useEffect, useLayoutEffect, useRef, useCallback } from "react";
import type { Message } from "../contracts";
import { richApi } from "../rich-api";
import { errorText } from "../api";
export function useConversationActivity({
  conversationId,
  messages,
  ready,
  enabled,
  query,
  onError,
}: {
  conversationId: string;
  messages: Message[];
  ready: boolean;
  enabled: boolean;
  query: string;
  onError: (message: string) => void;
}) {
  const timeline = useRef<HTMLDivElement>(null),
    content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true),
    initialized = useRef("");
  useLayoutEffect(() => {
    const node = timeline.current;
    if (!ready || !node || query) return;
    if (initialized.current !== conversationId) {
      initialized.current = conversationId;
      pinned.current = true;
    }
    if (pinned.current) node.scrollTop = node.scrollHeight;
  }, [messages, ready, conversationId, query, timeline]);
  useEffect(() => {
    if (!content.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const node = timeline.current;
      if (node && pinned.current && !query) node.scrollTop = node.scrollHeight;
    });
    observer.observe(content.current);
    return () => observer.disconnect();
  }, [content, timeline, query]);
  const latest = messages.at(-1)?.id;
  useEffect(() => {
    if (!enabled || !ready || !latest) return;
    let active = true,
      inflight = false,
      lastRead = "";
    async function read() {
      if (
        !active ||
        inflight ||
        lastRead === latest ||
        document.visibilityState !== "visible" ||
        !document.hasFocus()
      )
        return;
      inflight = true;
      try {
        await richApi.read(conversationId, latest!);
        lastRead = latest!;
        window.dispatchEvent(
          new CustomEvent("inbox-read", { detail: conversationId }),
        );
      } catch (e) {
        if (active) onError(errorText(e));
      } finally {
        inflight = false;
      }
    }
    void read();
    window.addEventListener("focus", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      active = false;
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [enabled, ready, conversationId, latest, onError]);
  const pending = messages
    .filter((m) =>
      m.rich?.attachments.some(
        (a) =>
          (["image", "video", "audio", "sticker"].includes(a.kind) ||
            (a.kind === "file" && /\.bin$/i.test(a.name))) &&
          a.state === "pending",
      ),
    )
    .map((m) => m.id)
    .slice(-1000)
    .join(",");
  useEffect(() => {
    if (!enabled || !ready || !pending) return;
    let active = true;
    void richApi.prepare(conversationId, pending.split(",")).catch((e) => {
      if (active) onError(errorText(e));
    });
    return () => {
      active = false;
    };
  }, [enabled, ready, pending, conversationId, onError]);
  const setTimeline = useCallback((node: HTMLDivElement | null) => {
    timeline.current = node;
  }, []);
  const setContent = useCallback((node: HTMLDivElement | null) => {
    content.current = node;
  }, []);
  return {
    follow: () => {
      pinned.current = true;
    },
    hold: () => {
      pinned.current = false;
    },
    setTimeline,
    setContent,
    metrics: () => ({
      height: timeline.current?.scrollHeight ?? 0,
      top: timeline.current?.scrollTop ?? 0,
    }),
    restoreOlder: (height: number, top: number) =>
      requestAnimationFrame(() => {
        const node = timeline.current;
        if (node) node.scrollTop = top + node.scrollHeight - height;
      }),
    onScroll: () => {
      const node = timeline.current;
      if (node)
        pinned.current =
          node.scrollHeight - node.scrollTop - node.clientHeight < 80;
    },
  };
}
