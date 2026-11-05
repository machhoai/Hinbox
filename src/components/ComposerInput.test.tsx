import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ComposerInput } from "./ComposerInput";
afterEach(cleanup);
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
