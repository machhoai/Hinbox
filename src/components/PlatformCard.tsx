import type { ReactNode } from "react";
import { GlassCard } from "./liquid-glass/glass-card";

export const settingsButton =
  "h-auto! min-h-11 min-w-0 max-w-full rounded-xl px-3! py-2 text-center whitespace-normal!";
export const primarySettingsButton = `${settingsButton} bg-[var(--brand)] text-[var(--on-brand)]`;
export const dangerSettingsButton = `${settingsButton} bg-[var(--danger-surface)] text-[var(--danger)]`;

export function PlatformCard({
  name,
  logo,
  status,
  account,
  connected = false,
  children,
}: {
  name: string;
  logo: string;
  status: string;
  account?: string | null;
  connected?: boolean;
  children?: ReactNode;
}) {
  return (
    <article aria-label={`Tài khoản ${name}`} className="min-w-0">
      <GlassCard
        material="tinted"
        shadow={false}
        className="flex h-full min-h-44 flex-col rounded-2xl border border-[var(--divider)] bg-[var(--surface-raised)] p-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--divider)] bg-white">
            <img
              src={logo}
              alt=""
              width={26}
              height={26}
              className="size-[26px] object-contain"
            />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold">{name}</h3>
            {account || connected ? (
              <p className="mt-1 text-sm text-[var(--ink-muted)] [overflow-wrap:anywhere]">
                {account || "Đã đăng nhập"}
              </p>
            ) : null}
          </div>
        </div>
        <p
          role="status"
          className={`mt-3 flex items-start gap-2 text-sm leading-5 ${connected ? "font-semibold text-[var(--brand)]" : "text-[var(--ink-muted)]"}`}
        >
          <span
            aria-hidden="true"
            className={`mt-1.5 size-2 shrink-0 rounded-full ${connected ? "bg-[var(--brand)]" : "bg-[var(--control-border)]"}`}
          />
          {status}
        </p>
        {children ? (
          <div className="mt-auto space-y-2 pt-4">{children}</div>
        ) : null}
      </GlassCard>
    </article>
  );
}
