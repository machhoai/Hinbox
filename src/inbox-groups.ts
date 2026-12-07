import { useEffect, useState } from "react";

export type ConversationGroup = {
  id: string;
  name: string;
  icon: string;
  conversations: string[];
};

export const conversationDragType = "application/x-unified-inbox-conversation";
export const groupDragType = "application/x-unified-inbox-group";
export const allConversations = "inbox";
export const favorites = "favorites";

export function isDuplicateGroupName(
  groups: ConversationGroup[],
  name: string,
  editingId: string | null,
) {
  const key = (value: string) =>
    value.trim().replace(/\s+/g, " ").normalize("NFC").toLocaleLowerCase("vi");
  const submitted = key(name);
  return groups.some((group) => group.id !== editingId && key(group.name) === submitted);
}

export function useInboxPreference<T>(
  key: string,
  read: (value: unknown) => T,
) {
  const [value, setValue] = useState(() => {
    try {
      return read(JSON.parse(localStorage.getItem(key) ?? "null"));
    } catch {
      return read(null);
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* The preference remains available for this session. */
    }
  }, [key, value]);
  return [value, setValue] as const;
}

export function conversationIds(value: unknown): string[] {
  return Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (item): item is string =>
              typeof item === "string" &&
              item.length > 0 &&
              item.length <= 128 &&
              !item.startsWith("preview-") &&
              !item.startsWith("fixture-"),
          ),
        ),
      ]
    : [];
}

export function readGroups(value: unknown): ConversationGroup[] {
  if (!Array.isArray(value)) return [];
  const groups = new Map<string, ConversationGroup>();
  for (const item of value) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !item.id.startsWith("group-") ||
      typeof item.name !== "string" ||
      !item.name.trim()
    )
      continue;
    groups.set(item.id, {
      id: item.id,
      name: item.name,
      icon: typeof item.icon === "string" ? item.icon : "folder",
      conversations: conversationIds(item.conversations),
    });
  }
  return [...groups.values()];
}

export function moveGroup(
  groups: ConversationGroup[],
  source: string,
  target: string,
) {
  const from = groups.findIndex((group) => group.id === source);
  const to = groups.findIndex((group) => group.id === target);
  if (from < 0 || to < 0 || from === to) return groups;
  const next = [...groups];
  const [group] = next.splice(from, 1);
  next.splice(to, 0, group);
  return next;
}
