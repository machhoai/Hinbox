import type { Ref } from "react";
import type { Connection } from "../contracts";
import type { useConversationWallpaper } from "../conversation-wallpaper";
import { ChevronDown, Options } from "../icons";
import { ConnectionPanel } from "./ConnectionPanel";
import { ConversationWallpaperSettings } from "./ConversationWallpaperSettings";
import { MediaCacheSettings } from "./MediaCacheSettings";
import { MessengerPanel } from "./MessengerPanel";
import { NotificationSettings } from "./NotificationSettings";
import { RecoveryCheck } from "./RecoveryCheck";
import { UpcomingPlatforms } from "./UpcomingPlatforms";

export function SystemSettings({
    headingRef,
    zalo,
    messenger,
    onZaloChange,
    onMessengerChange,
    onError,
    wallpaper,
}: {
    headingRef: Ref<HTMLHeadingElement>;
    zalo: Connection | null;
    messenger: Connection | null;
    onZaloChange: (value: Connection) => void;
    onMessengerChange: (value: Connection) => void;
    onError: (error: string) => void;
    wallpaper: ReturnType<typeof useConversationWallpaper>;
}) {
    return (
        <section
            aria-labelledby="system-settings-title"
            className="@container min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-[var(--surface)]"
        >
            <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 @lg:px-6 @3xl:px-8">
                <header className="flex items-center gap-3">
                    <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
                        <Options size={25} />
                    </span>
                    <h1
                        id="system-settings-title"
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-2xl font-bold tracking-tight"
                    >
                        Cài đặt hệ thống
                    </h1>
                </header>
                <section aria-labelledby="system-platforms-title">
                    <div className="mb-4">
                        <h2 id="system-platforms-title" className="text-lg font-bold">
                            Kết nối tài khoản
                        </h2>
                        <p className="mt-1 text-sm text-[var(--ink-muted)]">
                            Quản lý các tài khoản của bạn trong một hộp thư.
                        </p>
                    </div>
                    <div className="grid auto-rows-fr gap-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
                        <ConnectionPanel
                            connection={zalo}
                            onChange={onZaloChange}
                            onError={onError}
                        />
                        <MessengerPanel
                            connection={messenger}
                            onChange={onMessengerChange}
                            onError={onError}
                        />
                        <UpcomingPlatforms />
                    </div>
                </section>
                <ConversationWallpaperSettings {...wallpaper} />
                <div className="grid gap-4 @3xl:grid-cols-2">
                    <NotificationSettings onError={onError} />
                    <MediaCacheSettings onError={onError} />
                </div>
                {import.meta.env.DEV ? (
                    <details className="group rounded-2xl border border-[var(--divider)] bg-[var(--surface-raised)]">
                        <summary className="flex min-h-11 items-center justify-between gap-3 rounded-2xl px-5 text-sm font-semibold">
                            Kiểm tra hệ thống
                            <ChevronDown size={16} className="group-open:rotate-180" />
                        </summary>
                        <RecoveryCheck
                            messenger={messenger}
                            zalo={zalo}
                            ready={
                                zalo?.phase === "connected" && messenger?.phase === "connected"
                            }
                            onError={onError}
                        />
                    </details>
                ) : null}
            </div>
        </section>
    );
}
