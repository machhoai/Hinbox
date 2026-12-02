import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useMessengerTheme } from "./messenger-theme";

const calls = vi.hoisted(() => ({
  invoke: vi.fn(),
  watch: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: calls.invoke,
  isTauri: () => true,
}));
vi.mock("./database-updates", () => ({ watchDatabase: calls.watch }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("retries a pending theme and clears the background after a reset", async () => {
  let refresh!: () => Promise<void | boolean>;
  let generation = 1;
  let pending = false;
  let available = false;
  const clock = vi.spyOn(Date, "now").mockReturnValue(0);
  const cached = { light: { colors: ["#ff0000ff"] }, dark: null };
  calls.watch.mockImplementation((read: typeof refresh) => {
    refresh = read;
    return () => {};
  });
  calls.invoke.mockImplementation(async (command, { cachedOnly }) => {
    if (command === "messenger_theme_generation") return [generation, pending];
    if (!available || (cachedOnly && pending)) return cached;
    pending = false;
    return { light: null, dark: null };
  });
  const { result } = renderHook(() => useMessengerTheme("first"));
  await act(async () => void (await refresh()));
  expect(result.current).toBeDefined();

  generation += 1;
  pending = true;
  await act(async () => expect(await refresh()).toBe(true));
  expect(result.current).toBeDefined();
  await act(async () => expect(await refresh()).toBe(true));
  expect(
    calls.invoke.mock.calls.filter(([name]) => name === "read_messenger_theme"),
  ).toHaveLength(2);

  available = true;
  clock.mockReturnValue(10_000);
  await act(async () => expect(await refresh()).toBe(true));
  expect(result.current).toBeNull();
  await act(async () => expect(await refresh()).toBeUndefined());
});

it("applies cached themes automatically and reads again only after theme invalidation", async () => {
  let refresh: (() => Promise<void>) | undefined;
  let generation = 1;
  calls.watch.mockImplementation((read: () => Promise<void>) => {
    refresh = read;
    void read();
    return () => {
      refresh = undefined;
    };
  });
  calls.invoke.mockImplementation(async (command, { conversationId }) => {
    if (command === "messenger_theme_generation")
      return [generation, generation !== 1];
    if (conversationId !== "first") return null;
    return {
      light: {
        colors: [generation === 1 ? "#ff0000ff" : "#00ff00ff"],
        accent: generation === 1 ? "#ff8800ff" : "#008833ff",
        bubbleColors:
          generation === 1 ? ["#ffc800ff", "#fff100ff", "#ffff30ff"] : [],
      },
      dark: {
        colors: [],
        bubbleColors: ["#aaccbbff", "#123456ff"],
        textColors: { outgoing: "#000000ff", incoming: "#ddecffff" },
      },
      quickEmoji: generation === 1 ? "🌻" : "🎉",
    };
  });
  localStorage.setItem("unified-inbox.messenger-background.v1", "off");
  const { result, rerender } = renderHook(({ id }) => useMessengerTheme(id), {
    initialProps: { id: "first" },
  });
  await waitFor(() =>
    expect(result.current?.style).toEqual(
      expect.objectContaining({
        "--messenger-tint-light": "#ffc800",
        "--messenger-bubble-light": "#ffff30",
        "--messenger-bubble-dark": "#aaccbb",
        "--messenger-outgoing-text-dark": "#000000ff",
        "--messenger-incoming-text-dark": "#ddecffff",
        "--messenger-outgoing-text-light": undefined,
      }),
    ),
  );
  expect(result.current?.wallpaper.light?.gradient).toBe("linear-gradient(150deg, #ff0000ff, #ff0000ff)");
  expect(result.current?.quickEmoji).toBe("🌻");
  await refresh?.();
  expect(
    calls.invoke.mock.calls.filter(([name]) => name === "read_messenger_theme"),
  ).toHaveLength(1);
  generation += 1;
  await refresh?.();
  await waitFor(() =>
    expect(result.current?.style).toEqual(
      expect.objectContaining({
        "--messenger-tint-light": "#008833",
      }),
    ),
  );
  expect(result.current?.wallpaper.light?.gradient).toContain("#00ff00ff");
  expect(result.current?.quickEmoji).toBe("🎉");
  expect(
    calls.invoke.mock.calls.filter(([name]) => name === "read_messenger_theme"),
  ).toHaveLength(2);
  rerender({ id: "second" });
  expect(result.current).toBeUndefined();
});

it("reuses recently viewed themes and reloads a changed generation", async () => {
  let generation = 1;
  let refresh!: () => Promise<void | boolean>;
  calls.watch.mockImplementation((read: typeof refresh) => {
    refresh = read;
    return () => {};
  });
  calls.invoke.mockImplementation(async (command, { conversationId }) => {
    if (command === "messenger_theme_generation") return [generation, false];
    if (conversationId === "second") return null;
    return { light: { colors: [generation === 1 ? "#ff0000ff" : "#00ff00ff"] }, dark: null };
  });
  const { result, rerender } = renderHook(({ id }) => useMessengerTheme(id), {
    initialProps: { id: "first" },
  });
  await act(async () => void (await refresh()));
  rerender({ id: "second" });
  await act(async () => void (await refresh()));
  expect(result.current).toBeNull();
  rerender({ id: "first" });
  expect(result.current?.wallpaper.light?.gradient).toContain("#ff0000ff");
  await act(async () => void (await refresh()));
  expect(calls.invoke.mock.calls.filter(([command]) => command === "read_messenger_theme")).toHaveLength(2);
  generation++;
  await act(async () => void (await refresh()));
  expect(result.current?.wallpaper.light?.gradient).toContain("#00ff00ff");
});
