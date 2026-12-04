import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";
import { api, errorText } from "../api";
import { GlassCard } from "./liquid-glass/glass-card";
import { Switch } from "./liquid-glass/controls/Switch";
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
  async function toggle(next: boolean) {
    setBusy(true);
    try {
      if (
        next &&
        !(await isPermissionGranted()) &&
        (await requestPermission()) !== "granted"
      ) {
        onError("Chưa có quyền hiển thị thông báo Windows.");
        return;
      }
      await api.setNotifications(next);
      setEnabled(next);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function togglePreview(next: boolean) {
    setBusy(true);
    try {
      await api.setNotificationPreview(next);
      setPreview(next);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="notification-settings-title">
      <GlassCard
        material="tinted"
        shadow={false}
        className="h-full rounded-2xl border border-[var(--divider)] bg-[var(--surface-raised)] p-5"
      >
        <h2 id="notification-settings-title" className="text-lg font-bold">
          Thông báo tin mới
        </h2>
        <p className="mt-1 text-sm leading-6 text-[var(--ink-muted)]">
          Thông báo chỉ dành cho tin mới đến. Bấm vào thông báo để mở hội thoại.
        </p>
        <div className="mt-4 divide-y divide-[var(--divider)]">
          <Switch
            labelSide="left"
            className="w-full justify-between py-1"
            label="Thông báo Windows"
            checked={enabled}
            disabled={busy}
            onChange={(next) => void toggle(next)}
          />
          <Switch
            labelSide="left"
            className="w-full justify-between py-1"
            label="Hiển thị tên người gửi và nội dung tin"
            checked={preview}
            disabled={!enabled || busy}
            onChange={(next) => void togglePreview(next)}
          />
        </div>
      </GlassCard>
    </section>
  );
}
