import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ComposerInput } from "./ComposerInput";
import { shiftMentions } from "../mentions";
import { api } from "../api";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("selects the member by ID without sending or losing the UTF-16 position", async () => {
  vi.spyOn(api, "conversationMembers").mockResolvedValue([
    { sourceId: "101", name: "Ánh🚀", profileName: "Anh" },
    { sourceId: "102", name: "Anh (tôi)", profileName: "Anh", isSelf: true },
  ]);
  const send = vi.fn();
  const select = vi.fn();
  function Harness() {
    const [value, setValue] = useState("");
    return (
      <ComposerInput
        value={value}
        disabled={false}
        mentionGroup="group"
        onChange={setValue}
        onSend={send}
        onMention={select}
      />
    );
  }
  render(<Harness />);
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "😀 @Anh" } });
  const option = await screen.findByRole("option", { name: "Ánh🚀" });
  expect(option).toHaveTextContent(/^Ánh🚀$/u);
  expect(screen.queryByRole("option", { name: /tôi/u })).toBeNull();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(select).toHaveBeenCalledWith("😀 @Ánh🚀 ", 3, 7, {
    uid: "101",
    pos: 3,
    len: 6,
  });
  expect(send).not.toHaveBeenCalled();
});
it("moves mentions after edits and removes metadata when the tag itself changes", () => {
  const mentions = [{ uid: "101", pos: 3, len: 6 }];
  expect(shiftMentions("😀 @Ánh🚀", "A😀 @Ánh🚀", mentions, 1)).toEqual([
    { uid: "101", pos: 4, len: 6 },
  ]);
  expect(shiftMentions("😀 @Ánh🚀", "😀 @Án🚀", mentions, 6)).toEqual([]);
});
it("keeps the member picker available in encrypted chats without suggesting everyone", async () => {
  vi.spyOn(api, "conversationMembers").mockResolvedValue([
    { sourceId: "101", name: "Ánh", profileName: "Ánh" },
  ]);
  function Harness() {
    const [value, setValue] = useState("");
    return (
      <ComposerInput
        value={value}
        disabled={false}
        mentionGroup="encrypted-group"
        mentionEveryone={false}
        onChange={setValue}
        onSend={vi.fn()}
      />
    );
  }
  render(<Harness />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "@" } });
  await screen.findByRole("option", { name: "Ánh" });
  expect(screen.queryByRole("option", { name: "Mọi người" })).toBeNull();
});
it("sends on Enter, inserts a newline at the caret on Ctrl+Enter, and respects IME composition", () => {
  const send = vi.fn();
  function Harness() {
    const [value, setValue] = useState("FirstSecond");
    return (
      <ComposerInput
        value={value}
        disabled={false}
        onChange={setValue}
        onSend={send}
      />
    );
  }
  render(<Harness />);
  const input = screen.getByRole("textbox") as HTMLTextAreaElement;
  input.setSelectionRange(5, 5);
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  expect(input).toHaveValue("First\nSecond");
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(send).toHaveBeenCalledOnce();
});
it("grows to its content, caps its height and shrinks after sending", () => {
  const view = render(
    <ComposerInput
      value="one"
      disabled={false}
      onChange={vi.fn()}
      onSend={vi.fn()}
    />,
  );
  const input = screen.getByRole("textbox");
  Object.defineProperty(input, "scrollHeight", {
    configurable: true,
    value: 144,
  });
  view.rerender(
    <ComposerInput
      value="one\ntwo\nthree"
      disabled={false}
      onChange={vi.fn()}
      onSend={vi.fn()}
    />,
  );
  expect(input).toHaveStyle({ height: "144px" });
  Object.defineProperty(input, "scrollHeight", {
    configurable: true,
    value: 400,
  });
  view.rerender(
    <ComposerInput
      value="long"
      disabled={false}
      onChange={vi.fn()}
      onSend={vi.fn()}
    />,
  );
  expect(input).toHaveStyle({ height: "240px", overflowY: "auto" });
  Object.defineProperty(input, "scrollHeight", {
    configurable: true,
    value: 24,
  });
  view.rerender(
    <ComposerInput
      value=""
      disabled={false}
      onChange={vi.fn()}
      onSend={vi.fn()}
    />,
  );
  expect(input).toHaveStyle({ height: "48px" });
});
