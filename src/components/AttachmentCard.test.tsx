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
