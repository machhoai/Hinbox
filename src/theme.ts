import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSyncExternalStore } from "react";

export type ThemePreference = "light" | "dark" | "system";
const storageKey = "unified-inbox.theme.v1";
const media = window.matchMedia?.("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();
function storedPreference(): ThemePreference {
  try {
    const value = localStorage.getItem(storageKey);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}
let preference = storedPreference();
function apply() {
  const theme =
    preference === "system" ? (media?.matches ? "dark" : "light") : preference;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  if (isTauri())
    void getCurrentWindow()
      .setTheme(theme)
      .catch(() => {});
}
function notify() {
  apply();
  listeners.forEach((fn) => fn());
}
media?.addEventListener("change", notify);
window.addEventListener("storage", (event) => {
  if (event.key === storageKey) {
    preference = storedPreference();
    notify();
  }
});
apply();
export function setThemePreference(next: ThemePreference) {
  preference = next;
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    /* In-memory theme still works when storage is unavailable. */
  }
  notify();
}
export function useThemePreference() {
  return useSyncExternalStore(
    (callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    () => preference,
  );
}

export function useDarkTheme() {
  return useSyncExternalStore(
    (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    () => document.documentElement.dataset.theme === "dark",
  );
}
