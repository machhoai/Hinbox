import { useState } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MediaComposer } from "./MediaComposer";
import { richApi, inspectMedia, type StagedFile } from "../rich-api";
vi.mock("../rich-api", () => ({
  richApi: { pick: vi.fn(), stage: vi.fn() },
  inspectMedia: vi.fn((file) => Promise.resolve(file)),
  mediaURL: (id: string) => `http://uim.localhost/${id}`,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
const pdf: StagedFile = {
  id: "file",
  name: "report.pdf",
  kind: "file",
  mime: "application/pdf",
  size: 2048,
};
function Harness({
  onError = vi.fn(),
  onBusy = vi.fn(),
}: {
  onError?: (error: string) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [files, setFiles] = useState<StagedFile[]>([]);
  return (
    <MediaComposer
      disabled={false}
      files={files}
      onFilesChange={setFiles}
      onBusyChange={onBusy}
      onError={onError}
    />
  );
}
it("stages files with type, name and size but has no separate send buttons", async () => {
  vi.mocked(richApi.pick).mockResolvedValue([pdf]);
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Thêm tệp" }));
  await screen.findByText("report.pdf");
  expect(screen.getByText("PDF · 2.0 KB")).toBeInTheDocument();
  expect(richApi.pick).toHaveBeenCalledWith(false);
  expect(screen.queryByRole("button", { name: /Gửi/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/Tối đa 20 MB/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Bỏ report.pdf" }));
  expect(screen.queryByText("report.pdf")).not.toBeInTheDocument();
});
it("requests the image filter and retains valid files when another fails inspection", async () => {
  vi.mocked(richApi.pick).mockResolvedValue([
    { ...pdf, id: "bad", name: "bad.mp4", kind: "video" },
    pdf,
  ]);
  vi.mocked(inspectMedia).mockImplementation((file) =>
    file.id === "bad" ? Promise.reject(Error("decode")) : Promise.resolve(file),
  );
  const error = vi.fn();
  render(<Harness onError={error} />);
  fireEvent.click(screen.getByRole("button", { name: "Thêm ảnh" }));
  await screen.findByText("report.pdf");
  expect(error).toHaveBeenCalledWith(expect.stringContaining("bad.mp4"));
  expect(richApi.pick).toHaveBeenCalledWith(true);
});
it("stops recording into a removable audio preview without sending", async () => {
  const stopTrack = vi.fn();
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: vi
        .fn()
        .mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }),
    },
  });
  class FakeRecorder {
    static isTypeSupported() {
      return true;
    }
    state = "inactive";
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({
        data: new Blob(["audio"], { type: "audio/mp4" }),
      });
      this.onstop?.();
    }
  }
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.mocked(inspectMedia).mockImplementation(async (file) => file);
  vi.mocked(richApi.stage).mockResolvedValue({
    ...pdf,
    id: "voice",
    kind: "audio",
    mime: "audio/mp4",
    name: "Tin-thoai.m4a",
    size: 4096,
  });
  const busy = vi.fn();
  render(<Harness onBusy={busy} />);
  fireEvent.click(screen.getByRole("button", { name: "Ghi âm" }));
  await screen.findByRole("button", { name: "Dừng ghi âm" });
  expect(busy).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "Dừng ghi âm" }));
  await screen.findByText("Tin-thoai.m4a");
  await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
  expect(screen.getByText("Âm thanh · 4.0 KB")).toBeInTheDocument();
  expect(screen.getByLabelText("Nghe trước Tin-thoai.m4a")).toBeInTheDocument();
  expect(stopTrack).toHaveBeenCalled();
});
