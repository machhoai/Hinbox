import { useId, useState } from "react";
import type { FriendActionTarget } from "../contacts-api";

const friendActionLabels = {
  send: "Gửi lời mời",
  accept: "Chấp nhận",
  reject: "Từ chối",
  undo: "Thu hồi",
};

export function ZaloFriendConfirmation({
  action,
  name,
  buttonClass,
  disabled,
  onCancel,
  onConfirm,
}: {
  action: FriendActionTarget["action"];
  name: string;
  buttonClass: string;
  disabled: boolean;
  onCancel: () => void;
  onConfirm: (message: string) => void;
}) {
  const field = useId();
  const [message, setMessage] = useState("");
  const valid =
    new TextEncoder().encode(message).length <= 512 && !/\p{Cc}/u.test(message);
  return (
    <form
      className="mt-2 rounded-xl bg-[var(--selected)] p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && valid) onConfirm(message.trim());
      }}
    >
      <p className="break-words text-sm font-semibold">
        {friendActionLabels[action]} · {name}
      </p>
      {action === "send" && (
        <>
          <label htmlFor={field} className="mt-2 block text-sm">
            Lời nhắn (tùy chọn)
          </label>
          <input
            id={field}
            className="mt-1 min-h-11 w-full rounded-xl bg-[var(--surface)] px-3 focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
            value={message}
            maxLength={512}
            onChange={(event) => setMessage(event.target.value)}
            aria-invalid={!valid}
          />
          {!valid && (
            <p role="alert" className="mt-1 text-sm text-[var(--danger)]">
              Lời nhắn vượt giới hạn 512 byte hoặc chứa ký tự điều khiển.
            </p>
          )}
        </>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="submit"
          className={buttonClass}
          disabled={disabled || !valid}
        >
          Xác nhận {friendActionLabels[action].toLocaleLowerCase("vi")}
        </button>
        <button type="button" className={buttonClass} onClick={onCancel}>
          Hủy
        </button>
      </div>
    </form>
  );
}
