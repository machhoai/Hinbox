import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { MessageStatus } from "./MessageStatus";
afterEach(cleanup);
it("does not label a provider ACK as delivered or read", () => {
  const { rerender } = render(<MessageStatus state="accepted" />);
  expect(screen.getByRole("img", { name: "Đã gửi" })).toBeInTheDocument();
  rerender(<MessageStatus state="delivered" />);
  expect(screen.getByRole("img", { name: "Đã nhận" })).toBeInTheDocument();
  rerender(<MessageStatus state="read" group />);
  expect(
    screen.getByRole("img", { name: "Ít nhất một người đã đọc" }),
  ).toBeInTheDocument();
});
