import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContactsPane } from "./ContactsPane";
import type { ContactPage } from "../contacts-api";
const calls = vi.hoisted(() => ({
  accounts: vi.fn(),
  page: vi.fn(),
  refresh: vi.fn(),
  open: vi.fn(),
  requests: vi.fn(),
  refreshRequests: vi.fn(),
}));
vi.mock("../contacts-api", () => ({ contactsApi: calls }));
vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => true,
  invoke: vi
    .fn()
    .mockResolvedValue({ id: null, fileId: null, state: "unavailable" }),
}));
vi.mock("./DesignSystem", () => ({
  Avatar: ({ name }: { name: string }) => (
    <span aria-hidden="true">{name.slice(0, 1)}</span>
  ),
}));
const account = {
  id: "10000000-0000-4000-8000-000000000001",
  displayName: "Tài khoản một",
  active: true,
  platform: "zalo",
};
const contact = {
  id: "20000000-0000-4000-8000-000000000001",
  name: "Đặng Ánh",
  profileName: "Ánh",
};
const page: ContactPage = {
  contacts: [contact],
  total: 1,
  next: null,
  lastSuccess: 1794088800,
  syncState: "ready",
  errorCode: null,
};
beforeEach(() => {
  vi.resetAllMocks();
  calls.accounts.mockResolvedValue([account]);
  calls.page.mockResolvedValue(page);
  calls.refresh.mockResolvedValue(undefined);
});
afterEach(cleanup);
it("separates platforms, keyboard tabs and connection states without exposing unsupported Messenger actions", async () => {
  const messenger = {
    ...account,
    id: "10000000-0000-4000-8000-000000000002",
    platform: "messenger",
    displayName: "Tài khoản Messenger",
  };
  calls.accounts.mockResolvedValue([account, messenger]);
  calls.requests.mockResolvedValue({
    requests: [
      {
        contactId: contact.id,
        name: "Lời mời Facebook",
        message: "",
        sourceTime: null,
      },
    ],
    lastSuccess: page.lastSuccess,
    syncState: "ready",
  });
  calls.refreshRequests.mockResolvedValue(undefined);
  const onOpen = vi.fn();
  const view = render(
    <ContactsPane connected messengerConnected={false} onOpen={onOpen} />,
  );
  await screen.findByRole("button", { name: /Đặng Ánh/ });
  const zaloTab = screen.getByRole("tab", { name: "Zalo" });
  const messengerTab = screen.getByRole("tab", {
    name: "Messenger",
  });
  fireEvent.keyDown(zaloTab, { key: "ArrowRight" });
  expect(messengerTab).toHaveAttribute("aria-selected", "true");
  expect(messengerTab).toHaveFocus();
  await screen.findByText("Lời mời Facebook");
  expect(calls.requests).toHaveBeenCalledWith(messenger.id, "incoming");
  expect(
    screen.queryByRole("button", { name: "Bạn bè" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Đặng Ánh/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Làm mới lời mời" }),
  ).toBeDisabled();
  expect(screen.getByRole("combobox")).toHaveValue(messenger.id);
  view.rerender(
    <ContactsPane connected={false} messengerConnected onOpen={onOpen} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Đã gửi" }));
  await screen.findByText("Lời mời Facebook");
  fireEvent.click(screen.getByRole("button", { name: "Làm mới lời mời" }));
  await waitFor(() =>
    expect(calls.refreshRequests).toHaveBeenCalledWith(
      messenger.id,
      "outgoing",
    ),
  );
  expect(calls.open).not.toHaveBeenCalled();
  fireEvent.keyDown(messengerTab, { key: "Home" });
  await screen.findByRole("button", { name: /Đặng Ánh/ });
  expect(screen.getByRole("combobox")).toHaveValue(account.id);
});
it("keeps cached incoming requests on failure and refreshes the outgoing list separately", async () => {
  const opened = { conversation: { id: "chat" }, accountActive: true };
  const onOpen = vi.fn();
  calls.open.mockResolvedValue(opened);
  calls.refreshRequests.mockResolvedValue(undefined);
  calls.requests.mockImplementation(async (_: string, direction: string) =>
    direction === "incoming"
      ? {
          requests: [
            {
              contactId: contact.id,
              name: contact.name,
              message: "Xin chào",
              sourceTime: null,
            },
          ],
          syncState: "failed",
          lastSuccess: page.lastSuccess,
        }
      : { requests: [], syncState: "idle", lastSuccess: null },
  );
  render(<ContactsPane connected onOpen={onOpen} />);
  fireEvent.click(await screen.findByRole("button", { name: "Đã nhận" }));
  const request = await screen.findByRole("button", {
    name: /Đặng Ánh.*Xin chào.*Mở chat/,
  });
  expect(screen.getByText(/Chưa cập nhật được lời mời/)).toBeInTheDocument();
  expect(screen.getByText(/chỉ cung cấp một phần lời mời/)).toBeInTheDocument();
  fireEvent.click(request);
  await waitFor(() => expect(onOpen).toHaveBeenCalledWith(opened));
  expect(calls.open).toHaveBeenCalledWith(contact.id);

  fireEvent.click(screen.getByRole("button", { name: "Đã gửi" }));
  await screen.findByText("Chưa có dữ liệu lời mời đã lưu.");
  expect(screen.queryByText("Xin chào")).not.toBeInTheDocument();
  expect(
    screen.queryByText(/chỉ cung cấp một phần lời mời/),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Làm mới lời mời" }));
  await waitFor(() =>
    expect(calls.refreshRequests).toHaveBeenCalledWith(account.id, "outgoing"),
  );
  expect(calls.refresh).not.toHaveBeenCalled();
});
it("reads cached contacts offline and opens the selected local identity without sending a message", async () => {
  const onOpen = vi.fn();
  const opened = { conversation: { id: "chat" }, accountActive: true };
  calls.open.mockResolvedValue(opened);
  render(<ContactsPane connected={false} onOpen={onOpen} />);
  const button = await screen.findByRole("button", { name: /Đặng Ánh/ });
  expect(screen.getByText(/Đang xem danh bạ đã lưu/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Làm mới danh bạ" }),
  ).toBeDisabled();
  fireEvent.click(button);
  await waitFor(() => expect(calls.open).toHaveBeenCalledWith(contact.id));
  expect(onOpen).toHaveBeenCalledWith(opened);
  expect(calls.refresh).not.toHaveBeenCalled();
});
it("refreshes only the active connected account and blocks duplicate clicks", async () => {
  let finish!: () => void;
  calls.refresh.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  render(<ContactsPane connected onOpen={vi.fn()} />);
  const refresh = await screen.findByRole("button", {
    name: "Làm mới danh bạ",
  });
  fireEvent.click(refresh);
  fireEvent.click(refresh);
  expect(calls.refresh).toHaveBeenCalledTimes(1);
  expect(calls.refresh).toHaveBeenCalledWith(account.id);
  finish();
  await waitFor(() => expect(refresh).toBeEnabled());
});
it("a failed snapshot still displays cached friends and last sync time", async () => {
  calls.page.mockResolvedValue({
    ...page,
    syncState: "failed",
    errorCode: "interrupted",
  });
  render(<ContactsPane connected onOpen={vi.fn()} />);
  expect(await screen.findByRole("button", { name: /Đặng Ánh/ })).toBeEnabled();
  expect(screen.getByText(/Chưa cập nhật được danh bạ/)).toBeInTheDocument();
  expect(screen.getByText(/Lần đồng bộ gần nhất:/)).toBeInTheDocument();
});
it("search queries the whole cached account and ignores a late response for an old query", async () => {
  let old!: (value: ContactPage) => void;
  calls.page.mockImplementation((_: string, query: string) =>
    query === "old"
      ? new Promise<ContactPage>((r) => {
          old = r;
        })
      : Promise.resolve(
          query === "new" ? { ...page, contacts: [], total: 0 } : page,
        ),
  );
  render(<ContactsPane connected onOpen={vi.fn()} />);
  await screen.findByRole("button", { name: /Đặng Ánh/ });
  const search = screen.getByRole("textbox", { name: "Tìm bạn trong danh bạ" });
  fireEvent.change(search, { target: { value: "old" } });
  fireEvent.change(search, { target: { value: "new" } });
  expect(
    await screen.findByText("Không tìm thấy bạn phù hợp."),
  ).toBeInTheDocument();
  old(page);
  await waitFor(() =>
    expect(calls.page).toHaveBeenCalledWith(account.id, "new", 0),
  );
  expect(
    screen.queryByRole("button", { name: /Đặng Ánh/ }),
  ).not.toBeInTheDocument();
});
it("switching accounts isolates cached rows and prevents refreshing an inactive account", async () => {
  const other = {
    ...account,
    id: "10000000-0000-4000-8000-000000000002",
    displayName: "Tài khoản hai",
    active: false,
  };
  calls.accounts.mockResolvedValue([account, other]);
  calls.page.mockImplementation((id: string) =>
    Promise.resolve(
      id === account.id
        ? page
        : {
            ...page,
            contacts: [{ ...contact, id: "other", name: "Bạn khác" }],
          },
    ),
  );
  render(<ContactsPane connected onOpen={vi.fn()} />);
  await screen.findByRole("button", { name: /Đặng Ánh/ });
  fireEvent.change(
    screen.getByRole("combobox", { name: "Tài khoản danh bạ" }),
    { target: { value: other.id } },
  );
  expect(
    await screen.findByRole("button", { name: /Bạn khác/ }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Đặng Ánh/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Làm mới danh bạ" }),
  ).toBeDisabled();
});
it("pages locally without loading every friend into the DOM", async () => {
  calls.page.mockImplementation((_: string, _q: string, offset: number) =>
    Promise.resolve(
      offset === 0
        ? { ...page, total: 51, next: 50 }
        : { ...page, total: 51, contacts: [{ ...contact, name: "Trang hai" }] },
    ),
  );
  render(<ContactsPane connected onOpen={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Trang sau" }));
  expect(
    await screen.findByRole("button", { name: /Trang hai/ }),
  ).toBeInTheDocument();
  expect(calls.page).toHaveBeenCalledWith(account.id, "", 50);
  fireEvent.click(screen.getByRole("button", { name: "Trang trước" }));
  expect(
    await screen.findByRole("button", { name: /Đặng Ánh/ }),
  ).toBeInTheDocument();
});
it("empty accounts prompt login instead of pretending the friend list is empty", async () => {
  calls.accounts.mockResolvedValue([]);
  render(<ContactsPane connected={false} onOpen={vi.fn()} />);
  expect(
    await screen.findByText(/Đăng nhập Zalo trong Hệ thống/),
  ).toBeInTheDocument();
  expect(calls.page).not.toHaveBeenCalled();
});
