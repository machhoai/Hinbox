import {
    GlassButton,
    type GlassButtonProps,
} from "./liquid-glass/glass-button";

export function ComposerButton({ className = "", ...props }: GlassButtonProps) {
    return (
        <GlassButton
            size="sm"
            material="clear"
            tint={0.1}
            shadow={false}
            pull={true}
            className={`relative h-9! min-w-9 rounded-xl px-0! [&_svg]:size-[18px]!
        bg-[color-mix(in_srgb,var(--conversation-composer,var(--surface-raised))_65%,transparent)]
        text-[var(--conversation-action,var(--ink))] hover:bg-[var(--selected)]
        aria-expanded:bg-[var(--selected)] aria-pressed:bg-[var(--selected)] aria-pressed:ring-1 aria-pressed:ring-[var(--conversation-action,var(--brand))]
        ${className}`}
            {...props}
        />
    );
}
