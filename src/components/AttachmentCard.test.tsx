import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AttachmentCard } from "./AttachmentCard";
const calls = vi.hoisted(() => ({
  invoke: vi.fn(),
  save: vi.fn().mockResolvedValue(true),
  reveal: vi.fn().mockResolvedValue(undefined),
  attachment: vi.fn().mockResolvedValue({ state: "ready" }),
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: calls.invoke,
  convertFileSrc: () => "local-media",
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("loads only a thumbnail until the original is opened, even if the thumbnail fails", () => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
  render(
    <AttachmentCard
      file={{
        id: "attachment",
        name: "photo.png",
        kind: "image",
        mime: "image/png",
        size: 1024,
        state: "ready",
        fileId: "photo",
      }}
      download={vi.fn()}
    />,
  );
  const open = screen.getByRole("button", { name: "Mở ảnh photo.png" });
  const thumbnail = open.querySelector("img")!;
  expect(thumbnail).toHaveAttribute("src", "local-media/thumbnail/attachment");
  expect(thumbnail).toHaveAttribute("loading", "lazy");
  expect(screen.queryByAltText("photo.png")).not.toBeInTheDocument();
  fireEvent.error(thumbnail);
  expect(open.querySelector("img")).toBeNull();
  fireEvent.click(open);
  expect(screen.getByAltText("photo.png")).toHaveAttribute(
    "src",
    "local-media",
  );
  fireEvent(screen.getByRole("dialog"), new Event("close"));
  expect(screen.queryByAltText("photo.png")).not.toBeInTheDocument();
});

it.each(["audio", "video"] as const)("does not preload %s", (kind) => {
  const { container } = render(
    <AttachmentCard
      file={{
        id: "attachment",
        name: "clip",
        kind,
        mime: null,
        size: 1024,
        state: "ready",
        fileId: "clip",
      }}
      download={vi.fn()}
    />,
  );
  expect(container.querySelector(kind)).toHaveAttribute("preload", "none");
});
it("offers typed file download and reveal, without automatically downloading generic files", async () => {
  calls.invoke.mockImplementation(
    async (command: string, args: { attachmentId: string }) =>
      command === "g3_attachment"
        ? {
            id: args.attachmentId,
            name: "sample.pdf",
            kind: "file",
            mime: "application/pdf",
            size: 1024,
            state: "ready",
            fileId: crypto.randomUUID(),
          }
        : true,
  );
  const download = vi.fn().mockResolvedValue(undefined);
  render(
    <AttachmentCard
      file={{
        id: crypto.randomUUID(),
        name: "sample.pdf",
        kind: "file",
        mime: "application/pdf",
        size: 1024,
        state: "pending",
        fileId: null,
      }}
      download={download}
    />,
  );
  expect(screen.getByText("pdf")).toBeInTheDocument();
  expect(download).not.toHaveBeenCalled();
  expect(
    screen.getByRole("button", { name: "Hiển thị trong thư mục" }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Tải về" }));
  await waitFor(() =>
    expect(calls.invoke).toHaveBeenCalledWith("g3_export", expect.any(Object)),
  );
  expect(download).toHaveBeenCalledTimes(1);
});
it("reveals a ready file without starting a second download", async () => {
  const id = crypto.randomUUID();
  const download = vi.fn();
  render(
    <AttachmentCard
      file={{
        id,
        name: "sample.zip",
        kind: "file",
        mime: "application/zip",
        size: 1024,
        state: "ready",
        fileId: crypto.randomUUID(),
      }}
      download={download}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Hiển thị trong thư mục" }),
  );
  await waitFor(() =>
    expect(calls.invoke).toHaveBeenCalledWith("g3_reveal", {
      version: 1,
      attachmentId: id,
    }),
  );
  expect(download).not.toHaveBeenCalled();
});
