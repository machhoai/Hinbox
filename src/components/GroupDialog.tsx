import { Input } from "@ui-sdk/react/input";
import { useId, useState, type ComponentProps } from "react";
import {
  Briefcase,
  Folder,
  Heart,
  House,
  Star,
  Users,
  BookOpen,
  GraduationCap,
  Gamepad2,
  Plane,
  ShoppingBag,
  Music2,
  Coffee,
  CalendarDays,
  Hash,
  Zap,
  ArrowUp,
  ArrowDown,
  Trash2,
} from "lucide-react";
import type { ConversationGroup } from "../inbox-groups";
import { GlassButton } from "./liquid-glass/glass-button";
import { GlassCard } from "./liquid-glass/glass-card";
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
  home: [House, "Ngôi nhà"],
  star: [Star, "Ngôi sao"],
  book: [BookOpen, "Sách"],
  school: [GraduationCap, "Học tập"],
  game: [Gamepad2, "Trò chơi"],
  travel: [Plane, "Du lịch"],
  shopping: [ShoppingBag, "Mua sắm"],
  music: [Music2, "Âm nhạc"],
  coffee: [Coffee, "Cà phê"],
  calendar: [CalendarDays, "Lịch"],
  hash: [Hash, "Dấu thăng"],
  bolt: [Zap, "Tia chớp"],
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
  onClose,
  onSave,
  onDelete,
  onMove,
  canMoveUp,
  canMoveDown,
  finalFocus,
}: {
  group: ConversationGroup | null;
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
  const nameId = useId();
  const save = () => {
    if (name.trim()) onSave(name.trim(), icon);
  };

  return (
    <>
      <GlassDialog
        open={!confirm}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <GlassDialogContent finalFocus={finalFocus}>
          <GlassDialogTitle>
            {group ? "Chỉnh sửa nhóm" : "Tạo nhóm hội thoại"}
          </GlassDialogTitle>
          <GlassDialogDescription>
            Chọn biểu tượng và đặt tên cho nhóm trên thanh điều hướng.
          </GlassDialogDescription>
          <form
            className="flex min-h-0 flex-col gap-4 overflow-y-auto px-1.5 pb-1"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <div className="space-y-2">
              <label htmlFor={nameId} className="block text-sm font-semibold">
                Tên nhóm
              </label>
              <GlassCard
                tint={0.25}
                shadow={false}
                className="rounded-xl border border-current/20 focus-within:outline-2 focus-within:outline-[var(--brand)]"
              >
                <Input
                  id={nameId}
                  value={name}
                  onValueChange={setName}
                  maxLength={40}
                  required
                  placeholder="Ví dụ: Công việc"
                  className="h-11 w-full bg-transparent px-3 text-sm outline-none"
                />
              </GlassCard>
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
                  icon={<Trash2 />}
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
                disabled={!name.trim()}
                className="min-h-11 bg-[var(--brand)] text-white"
              >
                {group ? "Lưu thay đổi" : "Tạo nhóm"}
              </GlassButton>
            </GlassDialogFooter>
          </form>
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
