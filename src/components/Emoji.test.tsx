import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Emoji, EmojiText } from "./Emoji";
import { EmojiPicker } from "./EmojiPicker";
import { appleEmojis, findEmoji } from "../emoji";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

it("uses local Apple artwork for hearts, flags, keycaps and joined skin-tone emoji", () => {
  render(<EmojiText text="Xin chào ❤ 🇻🇳 1️⃣ 👩🏽‍💻!" />);
  for (const value of ["❤", "🇻🇳", "1️⃣", "👩🏽‍💻"]) {
    expect(screen.getByRole("img", { name: value })).toHaveStyle({
      backgroundSize: "63.9375em 63.9375em",
    });
    expect(findEmoji(value)).toBeDefined();
  }
  expect(screen.getByText(/Xin chào/)).toBeInTheDocument();
});

it("preserves unknown emoji and ordinary text", () => {
  const { container } = render(
    <>
      <EmojiText text="Nội dung gốc" />
      <Emoji value="unsupported" />
    </>,
  );
  expect(container.textContent).toBe("Nội dung gốcunsupported");
});

it("makes the complete catalog searchable including flags and skin variations", () => {
  const select = vi.fn();
  render(<EmojiPicker onSelect={select} />);
  expect(appleEmojis.length).toBeGreaterThan(3000);
  fireEvent.click(screen.getByRole("button", { name: "Cờ" }));
  expect(screen.getByRole("button", { name: "Cờ" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Tìm emoji" }), {
    target: { value: "🇻🇳" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Chèn 🇻🇳" }));
  expect(select).toHaveBeenCalledWith("🇻🇳");
  fireEvent.change(screen.getByRole("textbox", { name: "Tìm emoji" }), {
    target: { value: "👩🏽‍💻" },
  });
  fireEvent.contextMenu(screen.getByRole("button", { name: "Chèn 👩‍💻" }));
  fireEvent.click(screen.getByRole("button", { name: "Chọn 👩🏽‍💻" }));
  expect(select).toHaveBeenCalledWith("👩🏽‍💻");
});

it("shows one skin variant, opens choices on hold without selecting, and remembers the replacement", () => {
  vi.useFakeTimers();
  const select = vi.fn();
  const view = render(<EmojiPicker onSelect={select} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Tìm emoji" }), {
    target: { value: "👍" },
  });
  const initial = screen.getByRole("button", { name: "Chèn 👍" });
  expect(
    screen.queryByRole("button", { name: "Chèn 👍🏽" }),
  ).not.toBeInTheDocument();
  fireEvent.pointerDown(initial, { button: 0, clientX: 10, clientY: 10 });
  act(() => vi.advanceTimersByTime(450));
  expect(select).not.toHaveBeenCalled();
  const dialog = screen.getByRole("dialog", { name: "Chọn phiên bản màu da" });
  expect(within(dialog).getAllByRole("button")).toHaveLength(6);
  fireEvent.pointerUp(initial);
  fireEvent.click(initial);
  expect(select).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Chọn 👍🏽" }));
  expect(select).toHaveBeenLastCalledWith("👍🏽");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Chèn 👍🏽" })).toBeInTheDocument();
  view.unmount();
  render(<EmojiPicker onSelect={select} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Tìm emoji" }), {
    target: { value: "👍" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Chèn 👍🏽" }));
  expect(select).toHaveBeenCalledTimes(2);
});

it("cancels a hold when scrolling and allows dismissing variants with Escape", () => {
  vi.useFakeTimers();
  render(<EmojiPicker onSelect={vi.fn()} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Tìm emoji" }), {
    target: { value: "👍" },
  });
  const button = screen.getByRole("button", { name: "Chèn 👍" });
  fireEvent.pointerDown(button, { button: 0 });
  fireEvent.pointerCancel(button);
  act(() => vi.advanceTimersByTime(500));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.keyDown(button, { key: "ArrowDown", altKey: true });
  const dialog = screen.getByRole("dialog", { name: "Chọn phiên bản màu da" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(button).toHaveFocus();
});

it("restores recent emoji and keeps the scrolling list small", () => {
  const first = render(<EmojiPicker onSelect={vi.fn()} />);
  expect(screen.getAllByRole("button").length).toBeLessThan(160);
  fireEvent.click(screen.getByRole("button", { name: "Chèn 😀" }));
  first.unmount();
  render(<EmojiPicker onSelect={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Gần đây" }));
  expect(screen.getByRole("heading", { name: "Gần đây" })).toBeInTheDocument();
});
