import { useCallback, useRef } from "react";
import { richApi } from "./rich-api";

type Candidate = {
  conversationId: string;
  attachmentId: string;
  inTimeline: boolean;
  visible: boolean;
};

const candidates = new Map<Element, Candidate>();
let observer: IntersectionObserver | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let publishing = false;
let changed = false;

function schedule() {
  if (changed) return;
  changed = true;
  clearTimeout(timer);
  if (!publishing) timer = setTimeout(() => void publish(), 50);
}

async function publish() {
  publishing = true;
  changed = false;
  const visible = (document.hidden ? [] : [...candidates])
    .filter(([node, entry]) => node.isConnected && entry.visible)
    .map(([, entry]) => entry);
  const conversationId = visible.at(-1)?.conversationId ?? null;
  const current = visible.filter(
    (entry) => entry.conversationId === conversationId,
  );
  const attachmentIds = [
    ...new Set([
      ...current
        .filter((entry) => entry.inTimeline)
        .map((entry) => entry.attachmentId),
      ...current
        .filter((entry) => !entry.inTimeline)
        .map((entry) => entry.attachmentId),
    ]),
  ].slice(0, 64);
  let retry = false;
  try {
    await richApi.visibleMedia(conversationId, attachmentIds);
  } catch {
    retry = true;
  } finally {
    publishing = false;
    // Refresh the native lease while a viewport stays open. The IPC stores
    // visibility only and does not write to SQLite.
    if (changed || retry || attachmentIds.length)
      timer = setTimeout(
        () => void publish(),
        changed ? 50 : retry ? 2000 : 15000,
      );
  }
}

function getObserver() {
  return (observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const candidate = candidates.get(entry.target);
        if (!candidate) continue;
        const visible = entry.isIntersecting && entry.intersectionRatio > 0;
        if (candidate.visible === visible) continue;
        candidate.visible = visible;
        schedule();
      }
    },
    { threshold: [0, 0.001] },
  ));
}

export function useVisibleMedia(
  conversationId: string | undefined,
  attachmentId: string,
  eligible: boolean,
  inTimeline = false,
) {
  const previous = useRef<Element | null>(null);
  return useCallback(
    (node: HTMLElement | null) => {
      if (previous.current) {
        const old = candidates.get(previous.current);
        observer?.unobserve(previous.current);
        candidates.delete(previous.current);
        if (old?.visible) schedule();
        if (!candidates.size)
          document.removeEventListener("visibilitychange", schedule);
      }
      previous.current = null;
      if (
        !node ||
        !conversationId ||
        !eligible ||
        typeof IntersectionObserver === "undefined"
      )
        return;
      previous.current = node;
      if (!candidates.size)
        document.addEventListener("visibilitychange", schedule);
      candidates.set(node, {
        conversationId,
        attachmentId,
        inTimeline,
        visible: false,
      });
      getObserver().observe(node);
    },
    [conversationId, attachmentId, eligible, inTimeline],
  );
}
