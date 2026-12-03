import Bold from "lucide-react/icons/bold";
import Italic from "lucide-react/icons/italic";
import Underline from "lucide-react/icons/underline";
import Strikethrough from "lucide-react/icons/strikethrough";
import List from "lucide-react/icons/list";
import ListOrdered from "lucide-react/icons/list-ordered";
import IndentIncrease from "lucide-react/icons/indent-increase";
import IndentDecrease from "lucide-react/icons/indent-decrease";
import Undo from "lucide-react/icons/undo-2";
import Redo from "lucide-react/icons/redo-2";
import Eraser from "lucide-react/icons/eraser";
import Type from "lucide-react/icons/type";
import {
    zaloColors,
    zaloSizes,
    type ZaloCommand,
    type ZaloToken,
} from "../zalo-format";
import { ComposerButton } from "./ComposerButton";
import { GlassSelect } from "./liquid-glass/glass-select";

const inline = [
    ["b", "In đậm", Bold, "Control+B"],
    ["i", "In nghiêng", Italic, "Control+I"],
    ["u", "Gạch chân", Underline, "Control+U"],
    ["s", "Gạch ngang", Strikethrough],
] as const;
const actions = [
    ["lst_1", "Danh sách dấu đầu dòng", List],
    ["lst_2", "Danh sách đánh số", ListOrdered],
    ["indent", "Thụt lề", IndentIncrease],
    ["outdent", "Bỏ thụt lề", IndentDecrease],
    ["undo", "Hoàn tác", Undo, "Control+Z"],
    ["redo", "Làm lại", Redo, "Control+Shift+Z"],
    ["clear", "Bỏ định dạng", Eraser],
] as const;
const pressed =
    "aria-pressed:outline-1 aria-pressed:outline-offset-[-1px] aria-pressed:outline-[var(--conversation-action,var(--brand))]";

const selectOpeningSpeed = 2.4;

function ColorSwatch({ color }: { color: string }) {
    return (
        <span
            aria-hidden="true"
            className="block size-4 rounded-full"
            style={{ backgroundColor: color }}
        />
    );
}

export function ZaloFormatTools({
    active,
    onFormat,
    disabled,
}: {
    active: ZaloToken[];
    onFormat: (command: ZaloCommand) => void;
    disabled: boolean;
}) {
    const selectedColor =
        zaloColors.find(([value]) => value !== "black" && active.includes(value)) ??
        zaloColors[0];

    function tools(rows: typeof inline | typeof actions) {
        return rows.map(([id, label, Icon, key]) => (
            <ComposerButton
                key={id}
                aria-label={label}
                title={key ? `${label} (${key.replace("Control", "Ctrl")})` : label}
                aria-keyshortcuts={key}
                aria-pressed={
                    id === "b" ||
                        id === "i" ||
                        id === "u" ||
                        id === "s" ||
                        id === "lst_1" ||
                        id === "lst_2"
                        ? active.includes(id)
                        : undefined
                }
                className={pressed}
                disabled={disabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onFormat(id)}
            >
                <Icon aria-hidden="true" />
            </ComposerButton>
        ));
    }
    return (
        <>
            {tools(inline)}
            <GlassSelect
                compact
                openingSpeed={selectOpeningSpeed}
                label="Cỡ chữ"
                tint={0.1}
                icon={<Type aria-hidden="true" className="size-4" />}
                disabled={disabled}
                value={
                    zaloSizes.find(
                        ([value]) => value !== "normal-size" && active.includes(value),
                    )?.[0] ?? "normal-size"
                }
                options={zaloSizes.map(([value, label]) => ({
                    value,
                    textValue: label,
                    label: (
                        <span className="zalo-formatted-text">
                            <span data-draft-format={value}>{label}</span>
                        </span>
                    ),
                }))}
                onValueChange={(next) => {
                    const size = zaloSizes.find(([value]) => value === next);
                    if (size) onFormat(size[0]);
                }}
            />
            <GlassSelect
                compact
                openingSpeed={selectOpeningSpeed}
                tint={0.1}
                label="Màu chữ"
                triggerValue={<ColorSwatch color={selectedColor[2]} />}
                disabled={disabled}
                value={selectedColor[0]}
                options={zaloColors.map(([value, label, color]) => ({
                    value,
                    textValue: label,
                    label: (
                        <span className="inline-flex items-center gap-2">
                            <ColorSwatch color={color} />
                            {label}
                        </span>
                    ),
                }))}
                onValueChange={(next) => {
                    const color = zaloColors.find(([value]) => value === next);
                    if (color) onFormat(color[0]);
                }}
            />
            {tools(actions)}
        </>
    );
}
