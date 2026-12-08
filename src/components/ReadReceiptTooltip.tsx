import { useGSAP } from "@gsap/react";
import { Tooltip, TooltipContent } from "@ui-sdk/react/tooltip";
import gsap from "gsap";
import { useRef, useState, type ReactNode } from "react";
import type { Message } from "../contracts";

gsap.registerPlugin(useGSAP);

export function ReadReceiptTooltip({
  readBy,
  children,
}: {
  readBy: NonNullable<Message["readBy"]>;
  children: ReactNode;
}) {
  const [present, setPresent] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const { names, unknownCount } = readBy;

  useGSAP(
    () => {
      if (
        !present ||
        !panel.current ||
        typeof window.matchMedia !== "function"
      ) {
        return;
      }
      const surface = panel.current;
      const motion = gsap.matchMedia();
      motion.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          surface,
          {
            opacity: 0,
            y: surface.parentElement?.dataset.side === "bottom" ? -3 : 3,
          },
          {
            opacity: 1,
            y: 0,
            duration: 0.14,
            ease: "power3.out",
            clearProps: "opacity,transform",
          },
        );
      });
      return () => motion.revert();
    },
    { scope: panel, dependencies: [present], revertOnUpdate: true },
  );

  return (
    <Tooltip
      delay={250}
      closeDelay={100}
      toggleable
      onOpenChange={(open) => {
        if (open) setPresent(true);
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setPresent(false);
      }}
    >
      {children}
      <TooltipContent
        side="top"
        align="end"
        sideOffset={4}
        className="z-50 w-max max-w-[min(10.5rem,calc(100vw-1rem))] motion-safe:transition-opacity motion-safe:duration-100 motion-safe:data-[ending-style]:opacity-0"
      >
        <div
          ref={panel}
          className="flex max-h-[min(35vh,8.5rem)] flex-col rounded-lg border border-[var(--control-border)] bg-[var(--surface-raised)] px-2 py-1.5 text-xs leading-4 text-[var(--ink)] shadow-md"
        >
          <p className="mb-0.5 shrink-0 font-semibold text-[var(--ink-muted)]">
            Đã xem ({names.length + unknownCount})
          </p>
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            {names.length ? (
              <ul>
                {names.map((name, index) => (
                  <li key={index} className="wrap-anywhere">
                    {name}
                  </li>
                ))}
              </ul>
            ) : null}
            {unknownCount > 0 ? (
              <p className="text-[var(--ink-muted)]">
                {unknownCount} người chưa xác định được tên
              </p>
            ) : null}
          </div>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
