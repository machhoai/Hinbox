import { invoke, isTauri } from "@tauri-apps/api/core";

type Reader = { run: () => void; retry: boolean };
const readers = new Set<Reader>();
let timer: ReturnType<typeof setTimeout> | undefined;
let revision: string | undefined;
let generation = 0;

async function poll(token: number) {
  try {
    const next = await invoke<string>("get_ui_revision", { version: 1 });
    if (typeof next !== "string") throw new Error("Invalid database revision");
    if (token !== generation) return;
    const changed = next !== revision;
    revision = next;
    for (const reader of readers) if (changed || reader.retry) reader.run();
  } catch {
    // A failed revision read must not hide actual message/receipt changes.
    if (token === generation) for (const reader of readers) reader.run();
  } finally {
    if (token === generation && readers.size)
      timer = setTimeout(() => void poll(token), 2000);
  }
}

// One lightweight poll for all mounted readers; each refresh is serialized.
// Failed readers retry even if the database revision has stopped changing.
export function watchDatabase(
  refresh: () => Promise<void | boolean>,
): () => void {
  let active = true,
    running = false,
    again = false;
  const reader: Reader = { retry: false, run: () => void run() };
  async function run() {
    if (!active) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      try {
        reader.retry = (await refresh()) === true;
      } catch {
        reader.retry = true;
      }
    } while (active && again);
    running = false;
  }
  const first = readers.size === 0;
  readers.add(reader);
  if (isTauri()) {
    if (first) void poll(++generation);
    else reader.run();
  } else reader.run();
  return () => {
    active = false;
    readers.delete(reader);
    if (!readers.size) {
      generation++;
      clearTimeout(timer);
      revision = undefined;
    }
  };
}
