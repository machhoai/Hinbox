import { Apps } from "../icons";
import messengerLogo from "../assets/platforms/messenger.svg";
import zaloLogo from "../assets/platforms/zalo.svg";
type PlatformFilter = "all" | "messenger" | "zalo";
const platforms = [
    { id: "all", name: "Tất cả" },
    { id: "messenger", name: "Messenger", logo: messengerLogo },
    { id: "zalo", name: "Zalo", logo: zaloLogo },
] as const;
export function PlatformFilters({
    value,
    onChange,
}: {
    value: PlatformFilter;
    onChange: (value: PlatformFilter) => void;
}) {
    return (
        <div
            role="group"
            aria-label="Lọc theo nền tảng"
            className="mb-2 flex shrink-0 items-center gap-1.5 overflow-x-auto px-0.5 py-1.5"
        >
            {platforms.map((platform) => (
                <button
                    key={platform.id}
                    type="button"
                    aria-label={platform.name}
                    title={platform.name}
                    aria-pressed={value === platform.id}
                    onClick={() => onChange(platform.id)}
                    className={`inline-flex min-h-9 shrink-0 grow items-center justify-center gap-1 rounded-[10px] px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${value === platform.id ? "bg-[var(--selected)] text-[var(--brand)] ring-1 ring-inset ring-[var(--brand)]" : "bg-[var(--surface-raised)] text-[var(--ink-muted)] ring-1 ring-inset ring-[var(--divider)] hover:bg-[var(--brand-soft)]"}`}
                >
                    {"logo" in platform ? (
                        <img
                            src={platform.logo}
                            alt=""
                            aria-hidden="true"
                            width={22}
                            height={22}
                            className="size-5 shrink-0 object-contain"
                        />
                    ) : (
                        <Apps size={16} />
                    )}
                </button>
            ))}
        </div>
    );
}
