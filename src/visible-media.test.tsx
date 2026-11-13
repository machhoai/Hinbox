import { act, cleanup, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useVisibleMedia } from "./visible-media";

const calls = vi.hoisted(() => ({
  visibleMedia: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("./rich-api", () => ({ richApi: calls }));

function Tile({ id, timeline = false }: { id: string; timeline?: boolean }) {
  const ref = useVisibleMedia("chat", id, true, timeline);
  return <div ref={ref} data-testid={timeline ? "timeline" : id} />;
}

it("publishes only intersecting attachments, prioritizes the timeline, and clears the old viewport", async () => {
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  let intersect!: IntersectionObserverCallback;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        intersect = callback;
      }
      observe() {}
      unobserve() {}
    },
  );
  try {
    const view = render(
      <>
        <Tile id="gallery" />
        <Tile id="timeline" timeline />
        <Tile id="offscreen" />
      </>,
    );
    const change = (id: string, visible: boolean) =>
      ({
        target: view.getByTestId(id),
        isIntersecting: visible,
        intersectionRatio: visible ? 1 : 0,
      }) as unknown as IntersectionObserverEntry;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(calls.visibleMedia).not.toHaveBeenCalled();
    act(() =>
      intersect(
        [change("gallery", true), change("timeline", true)],
        {} as IntersectionObserver,
      ),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(calls.visibleMedia).toHaveBeenLastCalledWith("chat", [
      "timeline",
      "gallery",
    ]);
    act(() =>
      intersect([change("timeline", false)], {} as IntersectionObserver),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(calls.visibleMedia).toHaveBeenLastCalledWith("chat", ["gallery"]);
    view.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(calls.visibleMedia).toHaveBeenLastCalledWith(null, []);
  } finally {
    cleanup();
    visibility.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
