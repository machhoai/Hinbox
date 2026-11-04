import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MediaComposer } from "./MediaComposer";
import { richApi, inspectMedia } from "../rich-api";
vi.mock("../rich-api", () => ({
  richApi: { pick: vi.fn() },
  inspectMedia: vi.fn((file) => Promise.resolve(file)),
  mediaURL: (id: string) => `http://uim.localhost/${id}`,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
describe("media composer staging", () => {
  it("stages files without sending and requires explicit album action", async () => {
    vi.mocked(richApi.pick).mockResolvedValue([
      {
        id: "one",
        name: "one.png",
        kind: "image",
        mime: "image/png",
        size: 10,
      },
      {
        id: "two",
        name: "two.png",
        kind: "image",
        mime: "image/png",
        size: 10,
      },
    ]);
    const send = vi.fn(),
      album = vi.fn().mockResolvedValue(undefined);
    render(
      <MediaComposer
        disabled={false}
        onSend={send}
        onAlbum={album}
        onError={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Thêm ảnh / tệp" }));
    await screen.findByRole("button", { name: "Gửi album 2 ảnh" });
    expect(send).not.toHaveBeenCalled();
    expect(album).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Gửi album 2 ảnh" }));
    await waitFor(() => expect(album).toHaveBeenCalledOnce());
    expect(send).not.toHaveBeenCalled();
  });
  it("retains valid files when another media cannot be decoded", async () => {
    vi.mocked(richApi.pick).mockResolvedValue([
      {
        id: "broken",
        name: "broken.mp4",
        kind: "video",
        mime: "video/mp4",
        size: 10,
      },
      {
        id: "good",
        name: "good.txt",
        kind: "file",
        mime: "text/plain",
        size: 10,
      },
    ]);
    vi.mocked(inspectMedia).mockImplementation((file) =>
      file.id === "broken"
        ? Promise.reject(Error("decode"))
        : Promise.resolve(file),
    );
    const error = vi.fn();
    render(<MediaComposer disabled={false} onSend={vi.fn()} onError={error} />);
    fireEvent.click(screen.getByRole("button", { name: "Thêm ảnh / tệp" }));
    await screen.findByRole("button", { name: "Gửi 1 tệp" });
    expect(error).toHaveBeenCalledWith(expect.stringContaining("broken.mp4"));
    expect(screen.getByText("good.txt")).toBeInTheDocument();
  });
});
