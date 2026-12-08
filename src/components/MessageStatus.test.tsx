import {
  render,
  screen,
  cleanup,
  fireEvent,
  within,
} from "@testing-library/react";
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

it("lists Messenger reader names and unidentified readers when opened", async () => {
  render(
    <MessageStatus
      state="read"
      group
      readBy={{ names: ["An", "Bình"], unknownCount: 1 }}
    />,
  );
  const status = screen.getByRole("button", { name: "Người đã xem" });
  fireEvent.click(status);
  const tooltip = await screen.findByRole("tooltip");
  const names = within(tooltip);
  expect(names.getByText("An")).toBeVisible();
  expect(names.getByText("Bình")).toBeVisible();
  expect(names.getByText("1 người chưa xác định được tên")).toBeVisible();
});
