import { afterEach, expect, it, vi } from "vitest";
import { Profiler } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { Avatar } from "./components/DesignSystem";
const calls = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: calls.invoke,
  isTauri: () => true,
}));
vi.mock("./rich-api", () => ({
  mediaURL: (id: string) => `https://uim.localhost/${id}`,
}));
const id = "f7a53580-0014-4b88-a207-551fe5887701";
const photo = "f7a53580-0014-4b88-a207-551fe5887702";

it("does not commit a render every two seconds for an unchanged cached avatar", async () => {
  vi.useFakeTimers();
  try {
    calls.invoke.mockResolvedValue({ id, fileId: photo, state: "ready" });
    const rendered = vi.fn();
    render(
      <Profiler id="avatar" onRender={rendered}>
        <Avatar name="Cached" conversationId="idle-noop-avatar" />
      </Profiler>,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const initial = rendered.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(calls.invoke).toHaveBeenCalledTimes(1);
    expect(rendered).toHaveBeenCalledTimes(initial);
  } finally {
    vi.useRealTimers();
  }
});
afterEach(() => {
  cleanup();
  calls.invoke.mockReset();
  vi.unstubAllGlobals();
});

it("contact avatars use the existing cache with a local contact ID and never create a conversation", async () => {
  calls.invoke.mockResolvedValue({ id, fileId: photo, state: "ready" });
  const view = render(
    <Avatar name="Contact" contactId="contact-avatar-only" platform="zalo" />,
  );
  await waitFor(() =>
    expect(
      view.container.querySelector(`img[src="https://uim.localhost/${photo}"]`),
    ).toBeInTheDocument(),
  );
  expect(calls.invoke).toHaveBeenCalledWith("get_contact_avatar", {
    version: 1,
    contactId: "contact-avatar-only",
    refresh: false,
  });
  expect(calls.invoke).toHaveBeenCalledTimes(1);
});

it("coalesces repeated sender images and uses only local image URLs with a platform badge", async () => {
  calls.invoke.mockResolvedValue({ id, fileId: photo, state: "ready" });
  const view = render(
    <>
      <Avatar
        name="Same Name"
        conversationId="coalesce"
        messageId="one"
        senderKey="sender"
        platform="zalo"
        size="bubble"
      />
      <Avatar
        name="Same Name"
        conversationId="coalesce"
        messageId="two"
        senderKey="sender"
        platform="zalo"
        size="bubble"
      />
    </>,
  );
  await waitFor(() =>
    expect(
      view.container.querySelectorAll(
        `img[src="https://uim.localhost/${photo}"]`,
      ),
    ).toHaveLength(2),
  );
  expect(calls.invoke).toHaveBeenCalledTimes(1);
  expect(calls.invoke).toHaveBeenCalledWith(
    "get_avatar",
    expect.objectContaining({ conversationId: "coalesce", messageId: "one" }),
  );
  expect(view.container.querySelectorAll("img")).toHaveLength(4);
  expect(view.container.querySelector("img")?.className).toContain(
    "object-cover",
  );
});

it("never flashes the previous identity's photo and falls back after image failure", async () => {
  calls.invoke.mockResolvedValueOnce({ id, fileId: photo, state: "ready" });
  const view = render(<Avatar name="First Person" conversationId="switch-a" />);
  await waitFor(() =>
    expect(view.container.querySelector(`img[src*="${photo}"]`)).not.toBeNull(),
  );
  let resolve: (value: unknown) => void = () => {};
  calls.invoke.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  view.rerender(<Avatar name="Second Person" conversationId="switch-b" />);
  expect(view.container.querySelector(`img[src*="${photo}"]`)).toBeNull();
  expect(view.container.textContent).toContain("SP");
  const next = "f7a53580-0014-4b88-a207-551fe5887703";
  resolve({ id, fileId: next, state: "ready" });
  await waitFor(() =>
    expect(view.container.querySelector(`img[src*="${next}"]`)).not.toBeNull(),
  );
  calls.invoke.mockResolvedValue({ id, fileId: next, state: "ready" });
  fireEvent.error(view.container.querySelector("img")!);
  expect(view.container.textContent).toContain("SP");
  expect(view.container.querySelector("img")).toBeNull();
  await waitFor(() => expect(calls.invoke).toHaveBeenCalledTimes(3));
});

it("uses initials without requesting a photo when identity is unavailable", () => {
  render(<Avatar name="Unknown Person" />);
  expect(calls.invoke).not.toHaveBeenCalled();
});

it.each([
  { total: 2, photos: 2, remaining: null },
  { total: 3, photos: 3, remaining: null },
  { total: 4, photos: 4, remaining: null },
  { total: 5, photos: 3, remaining: 2 },
  { total: 11, photos: 3, remaining: 8 },
])(
  "shows $photos round member photos for a Zalo group of $total",
  async ({ total, photos, remaining }) => {
    calls.invoke.mockResolvedValue({
      id,
      fileId: null,
      state: "unavailable",
      reason: "no_photo",
      group: {
        total,
        loading: false,
        members: Array.from({ length: photos }, (_, index) => ({
          name: `Member ${index}`,
          fileId: photo,
        })),
      },
    });
    const view = render(
      <Avatar
        name="Zalo group"
        platform="zalo"
        conversationId={`zalo-group-of-${total}`}
      />,
    );
    await waitFor(() =>
      expect(
        view.container.querySelectorAll(`.rounded-full > img[src$="${photo}"]`),
      ).toHaveLength(photos),
    );
    expect(view.getByTitle(`${total} thành viên`).textContent).toBe(
      remaining?.toString() ?? "",
    );
    expect(calls.invoke).toHaveBeenCalledOnce();
  },
);

it("uses a member's initials when their photo fails and keeps the remaining count", async () => {
  calls.invoke.mockResolvedValue({
    id,
    fileId: null,
    state: "unavailable",
    reason: "no_photo",
    group: {
      total: 11,
      members: [{ name: "An Bùi", fileId: photo }],
      loading: false,
    },
  });
  const view = render(
    <Avatar
      name="Zalo group"
      platform="zalo"
      conversationId="zalo-group-broken-member-photo"
    />,
  );
  await waitFor(() =>
    expect(view.container.querySelector(`img[src$="${photo}"]`)).not.toBeNull(),
  );
  fireEvent.error(view.container.querySelector(`img[src$="${photo}"]`)!);
  expect(view.getByText("AB")).toBeInTheDocument();
  expect(view.getByText("8")).toBeInTheDocument();
});

it("waits for visibility before requesting a photo", async () => {
  let visible: IntersectionObserverCallback = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        visible = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  calls.invoke.mockResolvedValue({ id, fileId: photo, state: "ready" });
  const view = render(
    <Avatar name="Offscreen Person" conversationId="visibility" />,
  );
  expect(calls.invoke).not.toHaveBeenCalled();
  act(() =>
    visible(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    ),
  );
  await waitFor(() =>
    expect(view.container.querySelector("img")).not.toBeNull(),
  );
  expect(calls.invoke).toHaveBeenCalledOnce();
});
