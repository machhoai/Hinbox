import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";
import { api, errorText } from "../api";
export function NotificationSettings({
  onError,
}: {
  onError: (error: string) => void;
}) {
  const [preview, setPreview] = useState(true);
  const [enabled, setEnabled] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    void api
      .notificationsEnabled()
      .then(async (value) => {
        const show = await api.notificationPreview();
        if (active) {
          setEnabled(value);
          setPreview(show);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  async function toggle() {
    setBusy(true);
    try {
      if (
        !enabled &&
        !(await isPermissionGranted()) &&
        (await requestPermission()) !== "granted"
      ) {
        onError("Chưa có quyền hiển thị thông báo Windows.");
        return;
      }
      await api.setNotifications(!enabled);
      setEnabled(!enabled);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="my-6 rounded-2xl bg-[var(--brand-soft)] p-5">
      <h2 className="text-base font-semibold">Thông báo tin mới</h2>
      <p className="my-3 text-sm text-[var(--ink-muted)]">
        Chỉ thông báo tin mới đến, không thông báo lịch sử hoặc tin của bạn. Bấm
        thông báo để mở đúng hội thoại. Có thể ẩn nội dung để giữ riêng tư.
      </p>
      <button
        disabled={busy}
        aria-pressed={enabled}
        onClick={() => void toggle()}
        className="rounded-xl bg-[var(--selected)] px-4 py-3 text-sm"
      >
        {enabled ? "Tắt thông báo Windows" : "Bật thông báo Windows"}
      </button>
      <label className="mt-4 flex min-h-11 items-center gap-3 text-sm text-[var(--ink)]">
        <input
          type="checkbox"
          checked={preview}
          disabled={!enabled || busy}
          onChange={(e) => {
            const next = e.target.checked;
            setBusy(true);
            void api
              .setNotificationPreview(next)
              .then(() => setPreview(next))
              .catch((e) => onError(errorText(e)))
              .finally(() => setBusy(false));
          }}
          className="size-4 accent-[var(--brand)]"
        />
        Hiển thị tên người gửi và nội dung tin
      </label>
      <p className="mt-2 text-xs text-[var(--ink-muted)]">
        Trên Windows, thao tác mở hội thoại từ thông báo hoạt động khi banner
        đang hiển thị.
      </p>
    </section>
  );
}
