import type { ReactNode } from "react";

export const connectionButton =
  "min-h-11 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-[var(--on-brand)] transition-colors enabled:hover:brightness-110";
export const secondaryButton =
  "min-h-11 rounded-xl bg-[var(--selected)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition-colors enabled:hover:bg-[var(--brand-soft)]";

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
  children: ReactNode;
}) {
  return (
    <article
      aria-label={`Tài khoản ${name}`}
      className="flex min-w-0 flex-col rounded-2xl border border-[var(--divider)] bg-[var(--surface-raised)] p-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[var(--divider)] bg-white p-2.5">
          <img
            src={logo}
            alt=""
            width={28}
            height={28}
            className="size-7 object-contain"
          />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold">{name}</h3>
          <p
            role="status"
            className={`mt-1 text-xs leading-5 ${connected ? "font-semibold text-[var(--brand)]" : "text-[var(--ink-muted)]"}`}
          >
            {status}
          </p>
        </div>
      </div>
      <p className="mt-4 break-words text-sm text-[var(--ink-muted)]">
        {account || (connected ? "Đã đăng nhập" : "Chưa có tài khoản kết nối")}
      </p>
      <div className="mt-auto pt-5">{children}</div>
    </article>
  );
}
