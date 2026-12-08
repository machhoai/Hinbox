import { useCallback, useRef } from "react";
import { richApi } from "./rich-api";

type Candidate = {
  conversationId: string;
  attachmentId: string;
  inTimeline: boolean;
  lightweight: boolean;
  visible: boolean;
  nearby: boolean;
};

const candidates = new Map<Element, Candidate>();
let observers: IntersectionObserver[] | undefined;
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
    .filter(
      ([node, entry]) => node.isConnected && (entry.visible || entry.nearby),
    )
    .map(([, entry]) => entry);
  const conversationId =
    (visible.filter((entry) => entry.visible).at(-1) ?? visible.at(-1))
      ?.conversationId ?? null;
  const current = visible
    .filter((entry) => entry.conversationId === conversationId)
    .sort(
      (a, b) =>
        Number(b.visible) - Number(a.visible) ||
        Number(b.lightweight) - Number(a.lightweight) ||
        Number(b.inTimeline) - Number(a.inTimeline),
    );
  const attachmentIds = [
    ...new Set(current.map((entry) => entry.attachmentId)),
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

function getObservers() {
  return (observers ??= (["visible", "nearby"] as const).map(
    (range) =>
      new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const candidate = candidates.get(entry.target);
            if (!candidate) continue;
            const intersects =
              entry.isIntersecting && entry.intersectionRatio > 0;
            if (candidate[range] === intersects) continue;
            candidate[range] = intersects;
            schedule();
          }
        },
        {
          threshold: [0, 0.001],
          ...(range === "nearby" ? { scrollMargin: "240px 0px" } : {}),
        },
      ),
  ));
}

export function useVisibleMedia(
  conversationId: string | undefined,
  attachmentId: string,
  eligible: boolean,
  inTimeline = false,
  lightweight = false,
) {
  const previous = useRef<Element | null>(null);
  return useCallback(
    (node: HTMLElement | null) => {
      if (previous.current) {
        const old = candidates.get(previous.current);
        for (const observer of observers ?? [])
          observer.unobserve(previous.current);
        candidates.delete(previous.current);
        if (old?.visible || old?.nearby) schedule();
        if (!candidates.size) observers = undefined;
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
        lightweight,
        visible: false,
        nearby: false,
      });
      for (const observer of getObservers()) observer.observe(node);
    },
    [conversationId, attachmentId, eligible, inTimeline, lightweight],
  );
}
