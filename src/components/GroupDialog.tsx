import { useId, useRef, useState, type ComponentProps } from "react";
import {
    Airplane,
    ArrowDown,
    ArrowUp,
    BagHandle,
    Book,
    Briefcase,
    Cafe,
    Calendar,
    Flash,
    Folder,
    GameController,
    Heart,
    Home,
    Image,
    Keypad,
    Music,
    School,
    Star,
    Trash,
    Users,
} from "../icons";
import { useConversationWallpaper } from "../conversation-wallpaper";
import { isDuplicateGroupName, type ConversationGroup } from "../inbox-groups";
import { ConversationWallpaperSettings } from "./ConversationWallpaperSettings";
import { GlassButton } from "./liquid-glass/glass-button";
import { GlassInput } from "./liquid-glass/glass-input";
import {
    GlassDialog,
    GlassDialogClose,
    GlassDialogContent,
    GlassDialogDescription,
    GlassDialogFooter,
    GlassDialogTitle,
} from "./liquid-glass/glass-dialog";
import { GlassTabs } from "./liquid-glass/glass-tabs";

const icons = {
    folder: [Folder, "Thư mục"],
    work: [Briefcase, "Cặp công việc"],
    friends: [Users, "Bạn bè"],
    heart: [Heart, "Trái tim"],
    home: [Home, "Ngôi nhà"],
    star: [Star, "Ngôi sao"],
    book: [Book, "Sách"],
    school: [School, "Học tập"],
    game: [GameController, "Trò chơi"],
    travel: [Airplane, "Du lịch"],
    shopping: [BagHandle, "Mua sắm"],
    music: [Music, "Âm nhạc"],
    coffee: [Cafe, "Cà phê"],
    calendar: [Calendar, "Lịch"],
    hash: [Keypad, "Bàn phím"],
    bolt: [Flash, "Tia chớp"],
} as const;

export function GroupIcon({
    name,
    ...props
}: { name: string } & ComponentProps<typeof Folder>) {
    const [Icon] = Object.hasOwn(icons, name)
        ? icons[name as keyof typeof icons]
        : icons.folder;
    return <Icon aria-hidden="true" {...props} />;
}

export function GroupDialog({
    group,
    groups,
    onClose,
    onSave,
    onDelete,
    onMove,
    canMoveUp,
    canMoveDown,
    finalFocus,
}: {
    group: ConversationGroup | null;
    groups: ConversationGroup[];
    onClose: () => void;
    onSave: (name: string, icon: string) => void;
    onDelete: () => void;
    onMove: (direction: -1 | 1) => void;
    canMoveUp: boolean;
    canMoveDown: boolean;
    finalFocus: () => HTMLElement | null;
}) {
    const [name, setName] = useState(group?.name ?? "");
    const [icon, setIcon] = useState(group?.icon ?? "folder");
    const [confirm, setConfirm] = useState(false);
    const [wallpaperOpen, setWallpaperOpen] = useState(false);
    const wallpaperButton = useRef<HTMLButtonElement>(null);
    const wallpaper = useConversationWallpaper(wallpaperOpen ? group?.id ?? null : null);
    const nameId = useId();
    const nameErrorId = `${nameId}-error`;
    const trimmedName = name.trim();
    const duplicateName = isDuplicateGroupName(groups, trimmedName, group?.id ?? null);
    const canSave = Boolean(trimmedName) && !duplicateName;
    const save = () => {
        if (canSave) onSave(trimmedName, icon);
    };
    function closeWallpaper() {
        setWallpaperOpen(false);
        requestAnimationFrame(() => wallpaperButton.current?.focus());
    }

    return (
        <>
            <GlassDialog
                open={!confirm}
                onOpenChange={(open) => {
                    if (open) return;
                    if (wallpaperOpen) closeWallpaper();
                    else onClose();
                }}
            >
                <GlassDialogContent finalFocus={finalFocus}>
                    <GlassDialogTitle>
                        {wallpaperOpen ? "Ảnh nền nhóm" : group ? "Chỉnh sửa nhóm" : "Tạo nhóm hội thoại"}
                    </GlassDialogTitle>
                    <GlassDialogDescription>
                        {wallpaperOpen
                            ? "Dùng cho các hội thoại chưa có nền riêng khi mở nhóm này."
                            : "Chọn biểu tượng và đặt tên cho nhóm trên thanh điều hướng."}
                    </GlassDialogDescription>
                    {wallpaperOpen ? (
                        <>
                            <ConversationWallpaperSettings {...wallpaper} group />
                            <GlassDialogFooter>
                                <GlassButton autoFocus material="tinted" className="bg-current/5" onClick={closeWallpaper}>
                                    Xong
                                </GlassButton>
                            </GlassDialogFooter>
                        </>
                    ) : (
                        <form
                            className="flex min-h-0 flex-col gap-4 px-1.5 pb-1"
                            onSubmit={(event) => {
                                event.preventDefault();
                                save();
                            }}
                        >
                            <div className="space-y-2">
                                <label htmlFor={nameId} className="block text-sm font-semibold">
                                    Tên nhóm
                                </label>
                                <GlassInput
                                    id={nameId}
                                    value={name}
                                    onValueChange={setName}
                                    maxLength={40}
                                    required
                                    placeholder="Ví dụ: Công việc"
                                    aria-invalid={duplicateName || undefined}
                                    aria-describedby={duplicateName ? nameErrorId : undefined}
                                />
                                {duplicateName && (
                                    <p id={nameErrorId} role="status" className="text-sm text-[var(--danger)]">
                                        Tên nhóm này đã được sử dụng.
                                    </p>
                                )}
                            </div>
                            <div className="space-y-2">
                                <p className="text-sm font-semibold">Biểu tượng</p>
                                <GlassTabs
                                    orientation="vertical"
                                    aria-label="Biểu tượng"
                                    className="grid! grid-cols-4 gap-1.5! rounded-xl bg-current/5 p-1.5!"
                                    highlightClassName="bg-current/15"
                                    value={icon}
                                    onValueChange={setIcon}
                                    options={Object.entries(icons).map(([key, [, label]]) => ({
                                        value: key,
                                        "aria-label": label,
                                        label: (
                                            <span title={label} className="flex w-full justify-center">
                                                <GroupIcon name={key} size={19} />
                                            </span>
                                        ),
                                    }))}
                                />
                            </div>
                            {group && (
                                <GlassButton
                                    ref={wallpaperButton}
                                    material="tinted"
                                    pull={false}
                                    shadow={false}
                                    icon={<Image />}
                                    className="min-h-11 justify-start rounded-xl bg-current/5"
                                    onClick={() => setWallpaperOpen(true)}
                                >
                                    Ảnh nền nhóm
                                </GlassButton>
                            )}
                            {group && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <GlassButton
                                        material="tinted"
                                        pull={false}
                                        shadow={false}
                                        className="min-h-11 bg-current/5 px-3!"
                                        disabled={!canMoveUp}
                                        onClick={() => onMove(-1)}
                                        icon={<ArrowUp />}
                                        iconPosition="start"
                                    >
                                        Lên
                                    </GlassButton>
                                    <GlassButton
                                        material="tinted"
                                        pull={false}
                                        shadow={false}
                                        className="min-h-11 bg-current/5 px-3!"
                                        disabled={!canMoveDown}
                                        onClick={() => onMove(1)}
                                        icon={<ArrowDown />}
                                        iconPosition="start"
                                    >
                                        Xuống
                                    </GlassButton>
                                    <GlassButton
                                        material="tinted"
                                        pull={false}
                                        shadow={false}
                                        className="ml-auto min-h-11 text-[var(--danger)]"
                                        onClick={() => setConfirm(true)}
                                        icon={<Trash />}
                                        iconPosition="start"
                                    >
                                        Xóa nhóm
                                    </GlassButton>
                                </div>
                            )}
                            <GlassDialogFooter>
                                <GlassDialogClose>Hủy</GlassDialogClose>
                                <GlassButton
                                    type="submit"
                                    material="tinted"
                                    pull={false}
                                    shadow={false}
                                    disabled={!canSave}
                                    className="min-h-11 bg-[var(--brand)] text-white"
                                >
                                    {group ? "Lưu thay đổi" : "Tạo nhóm"}
                                </GlassButton>
                            </GlassDialogFooter>
                        </form>
                    )}
                </GlassDialogContent>
            </GlassDialog>
            <GlassDialog
                alert
                open={confirm}
                onOpenChange={(open) => {
                    if (!open) setConfirm(false);
                }}
            >
                <GlassDialogContent finalFocus={finalFocus}>
                    <GlassDialogTitle>Xóa nhóm {group?.name}?</GlassDialogTitle>
                    <GlassDialogDescription>
                        Các hội thoại trong nhóm vẫn có trong Tin nhắn.
                    </GlassDialogDescription>
                    <GlassDialogFooter>
                        <GlassDialogClose>Quay lại</GlassDialogClose>
                        <GlassDialogClose variant="destructive" onClick={onDelete}>
                            Xóa nhóm
                        </GlassDialogClose>
                    </GlassDialogFooter>
                </GlassDialogContent>
            </GlassDialog>
        </>
    );
}
