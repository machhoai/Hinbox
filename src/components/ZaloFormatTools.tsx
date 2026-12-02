import type { ReactNode } from "react";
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
import Palette from "lucide-react/icons/palette";
import {
  zaloColors,
  zaloSizes,
  type ZaloCommand,
  type ZaloToken,
} from "../zalo-format";
import { ComposerButton } from "./ComposerButton";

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

export function ZaloFormatTools({
  active,
  onFormat,
  disabled,
}: {
  active: ZaloToken[];
  onFormat: (command: ZaloCommand) => void;
  disabled: boolean;
}) {
  function choice(
    label: string,
    icon: ReactNode,
    items: {
      command: ZaloCommand;
      label: string;
      content: ReactNode;
      selected: boolean;
    }[],
  ) {
    return (
      <details
        className="relative open:z-40"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }}
      >
        <ComposerButton asChild>
          <summary
            aria-label={label}
            title={label}
            aria-disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              if (disabled) event.preventDefault();
            }}
          >
            {icon}
          </summary>
        </ComposerButton>
        <div
          role="group"
          aria-label={label}
          className="absolute bottom-full left-0 mb-2 flex w-max max-w-60 flex-wrap gap-1 rounded-xl border border-[var(--control-border)] bg-[var(--surface-raised)] p-2 shadow-xl"
        >
          {items.map(({ command, label, content, selected }) => (
            <ComposerButton
              key={command}
              aria-label={label}
              title={label}
              aria-pressed={selected}
              disabled={disabled}
              className={`${pressed} px-2!`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                onFormat(command);
              }}
            >
              {content}
            </ComposerButton>
          ))}
        </div>
      </details>
    );
  }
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
      {choice(
        "Cỡ chữ",
        <Type aria-hidden="true" />,
        zaloSizes.map(([command, label]) => ({
          command,
          label,
          content: label,
          selected:
            command === "normal-size"
              ? !active.some((mark) => mark.startsWith("f_"))
              : active.includes(command),
        })),
      )}
      {choice(
        "Màu chữ",
        <Palette aria-hidden="true" />,
        zaloColors.map(([command, label, color]) => ({
          command,
          label,
          selected:
            command === "black"
              ? !active.some((mark) => mark.startsWith("c_"))
              : active.includes(command),
          content: (
            <span
              aria-hidden="true"
              className="size-4 rounded-full border border-black/20"
              style={{ backgroundColor: color }}
            />
          ),
        })),
      )}
      {tools(actions)}
    </>
  );
}
