import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EmojiPicker } from "./EmojiPicker";
const calls = vi.hoisted(() => ({
  search: vi.fn(),
  stage: vi.fn(),
  track: vi.fn(),
}));
vi.mock("../gif-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../gif-api")>()),
  searchGifs: calls.search,
  stageGif: calls.stage,
  trackGif: calls.track,
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});
const gif = {
  id: "gif",
  title: "Happy cat",
  pageUrl: "https://giphy.com/gifs/gif",
  url: "https://media.giphy.com/media/gif/giphy.gif",
  previewUrl: "https://media.giphy.com/media/gif/100.gif",
  width: 100,
  height: 100,
};
const file = {
  id: "staged-gif",
  name: "GIPHY.gif",
  mime: "image/gif",
  kind: "image",
  size: 43,
};
it("saves the user key, loads GIFs, previews a selection and sends exactly once", async () => {
  calls.search.mockResolvedValue({
    gifs: [gif],
    nextOffset: 1,
    hasMore: false,
  });
  calls.stage.mockResolvedValue(file);
  let accept!: () => void;
  const send = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        accept = resolve;
      }),
  );
  render(<EmojiPicker onSelect={vi.fn()} onGifSend={send} />);
  fireEvent.click(screen.getByRole("tab", { name: "GIF" }));
  expect(screen.getByRole("textbox", { name: "Tìm GIF" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("API key GIPHY"), {
    target: { value: "my-key" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Lưu kết nối" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Chọn Happy cat" }),
  );
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Gửi GIF" }));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send).toHaveBeenCalledWith(file, expect.any(AbortSignal));
  expect(screen.getByRole("button", { name: "Đang gửi…" })).toBeDisabled();
  accept();
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Gửi GIF" }),
    ).not.toBeInTheDocument(),
  );
});
it("aborts a GIF download when the picker is unmounted before queueing", async () => {
  localStorage.setItem("unified-inbox.giphy-key", "my-key");
  calls.search.mockResolvedValue({
    gifs: [gif],
    nextOffset: 1,
    hasMore: false,
  });
  let finish!: (value: typeof file) => void;
  calls.stage.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const send = vi.fn();
  const view = render(<EmojiPicker onSelect={vi.fn()} onGifSend={send} />);
  fireEvent.click(screen.getByRole("tab", { name: "GIF" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Chọn Happy cat" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Gửi GIF" }));
  await waitFor(() => expect(calls.stage).toHaveBeenCalled());
  const signal = calls.stage.mock.calls[0][1] as AbortSignal;
  view.unmount();
  expect(signal.aborted).toBe(true);
  finish(file);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(send).not.toHaveBeenCalled();
});
it("does not offer sending GIFs as message reactions", () => {
  render(<EmojiPicker onSelect={vi.fn()} reaction />);
  expect(screen.queryByRole("tab", { name: "GIF" })).not.toBeInTheDocument();
});
