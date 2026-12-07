import { Input } from "@ui-sdk/react/input";
import type { ComponentProps } from "react";
import { GlassCard } from "./glass-card";

export function GlassInput({ className = "", ...props }: ComponentProps<typeof Input>) {
  const invalid = props["aria-invalid"] === true || props["aria-invalid"] === "true";
  return (
    <GlassCard
      tint={0.25}
      shadow={false}
      className={`rounded-xl border focus-within:outline-2 ${invalid ? "border-[var(--danger)] focus-within:outline-[var(--danger)]" : "border-current/20 focus-within:outline-[var(--brand)]"}`}
    >
      <Input
        {...props}
        className={`h-11 w-full bg-transparent px-3 text-sm outline-none ${className}`}
      />
    </GlassCard>
  );
}
