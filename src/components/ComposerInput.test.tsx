import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ComposerInput } from "./ComposerInput";
import { shiftMentions } from "../mentions";
import { api } from "../api";
import { formatDraft, type ComposerFormat } from "../composer-format";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function toggleFormat(value: string, caret: number, format: ComposerFormat) {
  const edit = formatDraft(value, caret, caret, format);
  return {
    value: edit.replacements.reduceRight(
      (text, row) => text.slice(0, row.start) + row.text + text.slice(row.end),
      value,
    ),
    caret: edit.start,
  };
}

it.each([
  ["bold", "*"],
  ["italic", "_"],
  ["strike", "~"],
  ["monospace", "`"],
] as const)(
  "adds word spacing when turning %s on and off at the caret",
  (format, marker) => {
    const normal = "Nội dung";
    const opened = toggleFormat(normal, normal.length, format);
    expect(opened.value).toBe(`${normal} ${marker}${marker}`);
    const edited =
      opened.value.slice(0, opened.caret) +
      "Test" +
      opened.value.slice(opened.caret);
    const closed = toggleFormat(edited, opened.caret + 4, format);
    expect(closed.value).toBe(`${normal} ${marker}Test${marker} `);
    expect(closed.caret).toBe(closed.value.length);
  },
);

it("reuses existing spaces and leaves a new line unindented when starting formatting", () => {
  expect(toggleFormat("Nội dung ", 9, "bold")).toEqual({
    value: "Nội dung **",
    caret: 10,
  });
  expect(toggleFormat("*Test* nha", 5, "bold")).toEqual({
    value: "*Test* nha",
    caret: 7,
  });
  expect(toggleFormat("Nội dung\n", 9, "bold")).toEqual({
    value: "Nội dung\n**",
    caret: 10,
  });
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
  expect(input.selectionStart).toBe(6);
  expect(input.selectionEnd).toBe(6);
  for (let i = 0; i < 20; i++) {
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  }
  expect(input).toHaveValue(`First${"\n".repeat(21)}Second`);
  expect(input.selectionStart).toBe(26);
  expect(input.selectionEnd).toBe(26);
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(send).toHaveBeenCalledOnce();
});
it("preserves repeated blank lines and accepts text after them", () => {
  const send = vi.fn();
  function Harness() {
    const [value, setValue] = useState("");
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
  for (let i = 1; i <= 16; i++) {
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    expect(input).toHaveValue("\n".repeat(i));
    expect(input.selectionStart).toBe(i);
  }
  fireEvent.change(input, { target: { value: `${input.value}Xin chào` } });
  expect(input).toHaveValue(`${"\n".repeat(16)}Xin chào`);
  expect(send).not.toHaveBeenCalled();
});
