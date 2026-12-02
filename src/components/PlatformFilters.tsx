import { Apps } from "../icons";
import messengerLogo from "../assets/platforms/messenger.svg";
import zaloLogo from "../assets/platforms/zalo.svg";
import { GlassButton } from "./liquid-glass/glass-button";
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
            className="grid min-w-0 flex-1 grid-cols-3 gap-1.5"
        >
            {platforms.map((platform) => (
                <GlassButton
                    key={platform.id}
                    tint={value === platform.id ? 1 : 0.2}
                    pull={false}
                    shadow={false}
                    aria-label={platform.name}
                    title={platform.name}
                    aria-pressed={value === platform.id}
                    onClick={() => onChange(platform.id)}
                    className="inbox-glass-button relative min-w-0 px-0! aria-pressed:bg-blue-500 aria-pressed:text-white aria-pressed:[--glass-tint:var(--color-blue-500)]"
                >
                    {"logo" in platform ? (
                        <img
                            src={platform.logo}
                            alt=""
                            aria-hidden="true"
                            width={22}
                            height={22}
                            className="relative z-10 size-5 shrink-0 object-contain"
                        />
                    ) : (
                        <Apps size={16} aria-hidden="true" className="relative z-10" />
                    )}
                </GlassButton>
            ))}
        </div>
    );
}
