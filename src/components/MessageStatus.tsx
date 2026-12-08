import {
    Check,
    DoubleCheck,
    Eye,
    Clock,
    AlertCircle,
    HelpCircle,
} from "../icons";
import { ReadReceiptTooltip } from "./ReadReceiptTooltip";
import { GlassButton } from "./liquid-glass/glass-button";

const glassHover =
    "motion-safe:transition-transform motion-safe:[&:hover:not([data-glass-ready])]:scale-110";

export function MessageStatus({
    state,
    group = false,
    readBy,
}: {
    state: string;
    group?: boolean;
    readBy?: Message["readBy"];
}) {
    const [showGlass, setShowGlass] = useState(false);
    const readHover = {
        onPointerEnter: (event: PointerEvent<HTMLElement>) => {
            if (event.pointerType === "mouse") setShowGlass(true);
        },
        onPointerLeave: () => setShowGlass(false),
    };
    const labels: Record<string, string> = {
        queued: "Đang chờ gửi",
        sending: "Đang gửi",
        accepted: "Đã gửi",
        sent: "Đã gửi",
        delivered: group ? "Ít nhất một người đã nhận" : "Đã nhận",
        read: group ? "Ít nhất một người đã đọc" : "Đã đọc",
        failed: "Gửi thất bại",
        unknown: "Chưa xác định kết quả gửi",
    };
    const Icon =
        state === "read"
            ? Eye
            : state === "delivered"
                ? DoubleCheck
                : ["sent", "accepted"].includes(state)
                    ? Check
                    : state === "failed"
                        ? AlertCircle
                        : state === "unknown"
                            ? HelpCircle
                            : Clock;
    const label = labels[state] ?? labels.unknown;
    if (group && state === "read" && readBy) {
        return (
            <ReadReceiptTooltip readBy={readBy}>
                <GlassButton
                    asChild
                    size="icon"
                    material="clear"
                    tint={0.2}
                    showGlass={showGlass}
                    shadow={false}
                    pull={true}
                    className={glassHover}
                >
                    <TooltipTrigger aria-label="Người đã xem" {...readHover}>
                        <Icon aria-hidden="true" size={14} />
                    </TooltipTrigger>
                </GlassButton>
            </ReadReceiptTooltip>
        );
    }
    if (state === "read") {
        return (
            <GlassButton
                asChild
                size="icon"
                showGlass={showGlass}
                shadow={false}
                pull={false}
                className={`size-4! cursor-default! ${glassHover}`}
            >
                <span role="img" aria-label={label} title={label} {...readHover}>
                    <Icon aria-hidden="true" size={14} />
                </span>
            </GlassButton>
        );
    }
    return (
        <span
            role="img"
            aria-label={label}
            title={label}
            className="inline-flex items-center"
        >
            <Icon aria-hidden="true" size={14} />
        </span>
    );
}
import { TooltipTrigger } from "@ui-sdk/react/tooltip";
import { useState, type PointerEvent } from "react";
import type { Message } from "../contracts";
