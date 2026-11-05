export function normalizeZaloMessage(
  message,
  names = new Map(),
  historical = false,
  ownId = "",
) {
  const data = message?.data ?? {};
  const kind = message?.type === 1 ? "group" : "user";
  const selfSent =
    !!message?.isSelf ||
    String(data.uidFrom ?? "") === "0" ||
    (!!ownId && String(data.uidFrom ?? "") === String(ownId));
  const threadId = String(
    kind === "user" && selfSent && data.idTo
      ? data.idTo
      : (message?.threadId ?? ""),
  );
  const sourceId = String(data.msgId ?? "");
  const sourceTime = Number(data.ts);
  if (
    !/^[0-9A-Za-z_-]{1,64}$/.test(threadId) ||
    !sourceId ||
    sourceId.length > 128 ||
    !Number.isSafeInteger(sourceTime) ||
    sourceTime <= 0
  )
    return null;
  const text = typeof data.content === "string";
  const types = {
    "chat.photo": "image",
    "chat.gif": "image",
    "chat.video.msg": "video",
    "chat.voice": "audio",
    "share.file": "file",
    "chat.sticker": "sticker",
  };
  const contentType = text ? "text" : (types[data.msgType] ?? "unsupported");
  const body = text
    ? Array.from(data.content).slice(0, 8000).join("")
    : ({
        image: "[Hình ảnh]",
        video: "[Video]",
        audio: "[Âm thanh]",
        file: "[Tệp đính kèm]",
        sticker: "[Nhãn dán]",
      }[contentType] ?? "[Nội dung chưa hỗ trợ]");
  const title =
    names.get(`${kind}:${threadId}`) ||
    (kind === "user" && !selfSent ? data.dName : "") ||
    `${kind === "group" ? "Nhóm" : "Hội thoại"} ${threadId.slice(-6)}`;
  return {
    threadId,
    sourceId,
    kind,
    title: Array.from(String(title)).slice(0, 256).join(""),
    body,
    contentType,
    sourceTime,
    selfSent,
    senderName: Array.from(
      String(
        selfSent
          ? "Bạn"
          : names.get(`user:${data.uidFrom}`) || data.dName || "",
      ),
    )
      .slice(0, 256)
      .join(""),
    historical,
  };
}
