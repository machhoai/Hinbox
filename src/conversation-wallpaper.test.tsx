import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ConversationWallpaperSettings } from "./components/ConversationWallpaperSettings";
import { useConversationWallpaper } from "./conversation-wallpaper";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

function Settings({ groupId }: { groupId?: string }) {
  return (
    <ConversationWallpaperSettings
      {...useConversationWallpaper(groupId)}
      group={groupId !== undefined}
    />
  );
}

it("keeps the existing wallpaper when picking is cancelled and restores changes on remount", async () => {
  const image = "data:image/jpeg;base64,wallpaper";
  let saved: string | null = null;
  let cancelPick = false;
  invoke.mockImplementation(async (command) => {
    if (command === "get_conversation_wallpaper") return saved;
    if (command === "pick_conversation_wallpaper") {
      if (cancelPick) return null;
      saved = image;
      return image;
    }
    if (command === "clear_conversation_wallpaper") saved = null;
  });
  const first = render(<Settings />);
  const pick = screen.getByRole("button", { name: "Chọn ảnh nền" });
  await waitFor(() => expect(pick).toBeEnabled());
  fireEvent.click(pick);
  expect(
    await screen.findByRole("img", { name: "Xem trước ảnh nền hội thoại" }),
  ).toHaveAttribute("src", image);
  cancelPick = true;
  const replace = screen.getByRole("button", { name: "Đổi ảnh nền" });
  fireEvent.click(replace);
  await waitFor(() => expect(replace).toBeEnabled());
  expect(
    screen.getByRole("img", { name: "Xem trước ảnh nền hội thoại" }),
  ).toHaveAttribute("src", image);
  first.unmount();

  const reopened = render(<Settings />);
  expect(
    await screen.findByRole("img", { name: "Xem trước ảnh nền hội thoại" }),
  ).toHaveAttribute("src", image);
  fireEvent.click(screen.getByRole("button", { name: "Gỡ ảnh nền" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("img", { name: "Xem trước ảnh nền hội thoại" }),
    ).toBeNull(),
  );
  expect(saved).toBeNull();
  reopened.unmount();
});

it("shares edits only with views of the same group and reloads saved group images", async () => {
  const common = "data:image/jpeg;base64,common";
  const work = "data:image/jpeg;base64,work";
  const saved = new Map([[undefined as string | undefined, common]]);
  invoke.mockClear();
  invoke.mockImplementation(async (command, { groupId }) => {
    if (command === "get_conversation_wallpaper")
      return saved.get(groupId) ?? null;
    if (command === "pick_conversation_wallpaper") {
      saved.set(groupId, work);
      return work;
    }
    if (command === "clear_conversation_wallpaper") saved.delete(groupId);
  });
  const view = render(
    <>
      <Settings />
      <div data-testid="work">
        <Settings groupId="group-work" />
      </div>
      <div data-testid="mirror">
        <Settings groupId="group-work" />
      </div>
      <div data-testid="home">
        <Settings groupId="group-home" />
      </div>
    </>,
  );
  const workEditor = within(screen.getByTestId("work"));
  const pick = workEditor.getByRole("button", { name: "Chọn ảnh nền" });
  await waitFor(() => expect(pick).toBeEnabled());
  fireEvent.click(pick);
  const preview = { name: "Xem trước ảnh nền nhóm" };
  expect(await workEditor.findByRole("img", preview)).toHaveAttribute(
    "src",
    work,
  );
  expect(
    within(screen.getByTestId("mirror")).getByRole("img", preview),
  ).toHaveAttribute("src", work);
  expect(
    within(screen.getByTestId("home")).queryByRole("img", preview),
  ).toBeNull();
  expect(
    screen.getByRole("img", { name: "Xem trước ảnh nền hội thoại" }),
  ).toHaveAttribute("src", common);
  expect(
    invoke.mock.calls.filter(
      ([command, options]) =>
        command === "get_conversation_wallpaper" &&
        options.groupId === "group-work",
    ),
  ).toHaveLength(1);
  view.unmount();

  const reopened = render(<Settings groupId="group-work" />);
  expect(await screen.findByRole("img", preview)).toHaveAttribute("src", work);
  fireEvent.click(screen.getByRole("button", { name: "Gỡ ảnh nền" }));
  await waitFor(() => expect(screen.queryByRole("img", preview)).toBeNull());
  expect(saved.get(undefined)).toBe(common);
  expect(saved.has("group-work")).toBe(false);
  reopened.unmount();
});
