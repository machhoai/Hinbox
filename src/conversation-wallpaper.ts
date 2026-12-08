import { invoke, isTauri } from "@tauri-apps/api/core";
import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";
import { errorText } from "./api";

const imageData = z.string().startsWith("data:image/jpeg;base64,").nullable();

type Scope = string | undefined;
type WallpaperState = {
  image: string | null;
  loading: boolean;
  busy: boolean;
  error: string;
};
type Entry = {
  state: WallpaperState;
  listeners: Set<() => void>;
  pending?: Promise<void>;
};

const idle: WallpaperState = {
  image: null,
  loading: false,
  busy: false,
  error: "",
};
const loading: WallpaperState = { ...idle, loading: true, busy: true };
// The active background and its editor share one read and any in-flight change.
const entries = new Map<Scope, Entry>();

function args(groupId: Scope) {
  return groupId === undefined ? { version: 1 } : { version: 1, groupId };
}

function publish(entry: Entry, state: WallpaperState) {
  entry.state = state;
  for (const listener of entry.listeners) listener();
}

function release(groupId: Scope, entry: Entry) {
  if (!entry.listeners.size && !entry.pending) entries.delete(groupId);
}

function run(
  groupId: Scope,
  entry: Entry,
  task: () => Promise<string | null | undefined>,
) {
  entry.pending = Promise.resolve()
    .then(task)
    .then((image) => {
      // The picker returns undefined on cancel, so the last saved image stays visible.
      publish(entry, {
        ...idle,
        image: image === undefined ? entry.state.image : image,
      });
    })
    .catch((error: unknown) => {
      const message =
        typeof error === "object" &&
        error &&
        "code" in error &&
        error.code === "invalid_request"
          ? "Không đọc được ảnh. Hãy chọn một ảnh JPG, PNG hoặc WebP hợp lệ."
          : errorText(error);
      publish(entry, { ...idle, image: entry.state.image, error: message });
    })
    .finally(() => {
      entry.pending = undefined;
      release(groupId, entry);
    });
  return entry.pending;
}

export function useConversationWallpaper(groupId?: string | null) {
  const available = isTauri() && groupId !== null;
  const scope = groupId ?? undefined;
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!available) return () => {};
      let entry = entries.get(scope);
      if (!entry) {
        entry = { state: loading, listeners: new Set() };
        entries.set(scope, entry);
        void run(scope, entry, async () =>
          imageData.parse(
            await invoke("get_conversation_wallpaper", args(scope)),
          ),
        );
      }
      const subscribed = entry;
      subscribed.listeners.add(listener);
      return () => {
        subscribed.listeners.delete(listener);
        release(scope, subscribed);
      };
    },
    [available, scope],
  );
  const getSnapshot = useCallback(
    () => (available ? (entries.get(scope)?.state ?? loading) : idle),
    [available, scope],
  );
  const state = useSyncExternalStore(subscribe, getSnapshot);

  async function change(action: "pick" | "clear") {
    const entry = entries.get(scope);
    if (!available || !entry || entry.pending) return;
    const operation = run(scope, entry, async () => {
      if (action === "pick") {
        return (
          imageData.parse(
            await invoke("pick_conversation_wallpaper", args(scope)),
          ) ?? undefined
        );
      }
      await invoke("clear_conversation_wallpaper", args(scope));
      return null;
    });
    publish(entry, { ...entry.state, busy: true, error: "" });
    await operation;
  }

  return { ...state, available, change };
}

export async function removeGroupWallpaper(groupId: string) {
  if (!isTauri()) return;
  await entries.get(groupId)?.pending;
  await invoke("clear_conversation_wallpaper", args(groupId));
}
