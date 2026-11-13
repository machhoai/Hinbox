import type { Message, Snapshot } from "./contracts";

// IPC returns JSON objects with new references even when their values match.
export function equalData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.keys(a),
    right = Object.keys(b);
  if (left.length !== right.length) return false;
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>;
  return left.every(
    (key) => Object.hasOwn(y, key) && equalData(x[key], y[key]),
  );
}

export function retainData<T>(previous: T, incoming: T): T {
  return equalData(previous, incoming) ? previous : incoming;
}

export function retainRows<T extends { id: string }>(
  previous: T[],
  incoming: T[],
): T[] {
  const old = new Map(previous.map((row) => [row.id, row]));
  const rows = incoming.map((row) => {
    const prior = old.get(row.id);
    return prior ? retainData(prior, row) : row;
  });
  return rows.length === previous.length &&
    rows.every((row, index) => row === previous[index])
    ? previous
    : rows;
}

export function retainSnapshot(
  previous: Snapshot | null,
  incoming: Snapshot,
): Snapshot {
  if (!previous) return incoming;
  return retainData(previous, {
    ...incoming,
    conversations: retainRows(previous.conversations, incoming.conversations),
  });
}

export function mergeMessages(
  previous: Message[],
  incoming: Message[],
): Message[] {
  const byId = new Map(previous.map((row) => [row.id, row]));
  for (const row of incoming) byId.set(row.id, row);
  const rows = [...byId.values()].sort(
    (a, b) => a.sourceTime - b.sourceTime || a.id.localeCompare(b.id),
  );
  return retainRows(previous, rows);
}
