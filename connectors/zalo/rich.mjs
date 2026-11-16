import { normalizeZaloMessage } from "./normalize.mjs";
import { incomingMentions } from "./mentions.mjs";
import { emojiByReactionIcon } from "./reactions.mjs";
import { mediaURL, sourceID } from "../protocol/media.mjs";
export function zaloReceipts(event, state, ownId) {
  const d = event?.data ?? {},
    kind = event?.type === 1 ? "group" : "user",
    threadId = String(event?.threadId ?? "");
  const sourceId = sourceID(d.realMsgId) ?? sourceID(d.msgId);
  if (!threadId || !sourceId) return [];
  const readActors = Array.isArray(d.seenUids) ? d.seenUids : [];
  const actors =
    state === "read"
      ? readActors.length
        ? readActors
        : [threadId]
      : Array.isArray(d.deliveredUids) && d.deliveredUids.length
        ? d.deliveredUids
        : [threadId];
  const rows = [];
  for (const actor of actors.slice(0, 100)) {
    const selfRead = String(actor) === ownId;
    if (selfRead && state !== "read") continue;
    rows.push({
      threadId,
      kind,
      sourceId,
      actorId: String(actor),
      state,
      selfRead,
    });
  }
  if (state === "delivered")
    for (const actor of readActors.slice(0, 100))
      rows.push({
        threadId,
        kind,
        sourceId,
        actorId: String(actor),
        state: "read",
        selfRead: String(actor) === ownId,
      });
  return rows;
}
const mapping = {
  "chat.photo": "image",
  "chat.gif": "image",
  "chat.video.msg": "video",
  "chat.voice": "audio",
  "share.file": "file",
  "chat.sticker": "sticker",
};
export function richZaloMessage(
  message,
  names,
  historical = false,
  ownId = "",
) {
  const base = normalizeZaloMessage(message, names, historical, ownId);
  if (!base) return null;
  const d = message.data;
  const content = d.content;
  let parameters = {};
  if (typeof content?.params === "string" && content.params.length < 16384) {
    try {
      parameters = JSON.parse(content.params);
    } catch {
      /* Optional metadata. */
    }
  }
  const context = {
    read: {
      msgId: base.sourceId,
      cliMsgId: String(d.cliMsgId ?? ""),
      uidFrom: String(d.uidFrom ?? ""),
      idTo: String(d.idTo ?? ""),
      msgType: d.msgType ?? "webchat",
      st: d.st ?? -1,
      at: d.at ?? -1,
      cmd: d.cmd ?? -1,
      ts: d.ts,
    },
    quote: {
      content,
      msgType: d.msgType,
      propertyExt: d.propertyExt,
      uidFrom: String(d.uidFrom ?? ""),
      msgId: base.sourceId,
      cliMsgId: String(d.cliMsgId ?? ""),
      ts: d.ts,
      ttl: d.ttl ?? 0,
    },
    cliMsgId: String(d.cliMsgId ?? ""),
    sender: String(d.uidFrom ?? ""),
    self: base.selfSent,
  };
  if (
    base.kind === "group" &&
    base.contentType === "text" &&
    base.body === content
  ) {
    const mentions = incomingMentions(base.body, d.mentions);
    if (mentions.length) context.mentions = mentions;
  }
  if (Buffer.byteLength(JSON.stringify(context)) > 60000) context.quote = null;
  const attachments = [];
  const kind = mapping[d.msgType];
  if (kind && content && typeof content === "object") {
    let url = content.href;
    if (typeof url === "string") {
      try {
        url = mediaURL(url, "zalo");
      } catch {
        url = null;
      }
    }
    if (url) {
      attachments.push({
        sourceKey: "0",
        name: String(
          content.title ||
            ({
              image: "Hình ảnh",
              video: "Video",
              audio: "Tin thoại",
              sticker: "Nhãn dán",
            }[kind] ??
              "Tệp đính kèm"),
        ).slice(0, 256),
        kind,
        mime: null,
        size:
          Number.isSafeInteger(parameters.fileSize) && parameters.fileSize >= 0
            ? parameters.fileSize
            : null,
        descriptor: { type: "url", url },
      });
    }
    if (kind === "sticker") {
      const id = Number(
        content.id ??
          content.stickerId ??
          parameters.id ??
          parameters.stickerId,
      );
      const cateId = Number(
        content.catId ??
          content.cateId ??
          parameters.catId ??
          parameters.cateId,
      );
      const type = Number(content.type ?? parameters.type ?? 3);
      if (
        Number.isSafeInteger(id) &&
        id > 0 &&
        Number.isSafeInteger(cateId) &&
        cateId >= 0 &&
        Number.isSafeInteger(type) &&
        type > 0
      )
        context.sticker = { id, cateId, type };
    }
  }
  return {
    message: base,
    context,
    attachments,
    replySource: sourceID(d.quote?.globalMsgId),
  };
}
const emojiByIcon = {
  "/-strong": "👍",
  "/-heart": "❤️",
  ":>": "😂",
  ":o": "😮",
  ":-((": "😢",
  ":-h": "😡",
  "": "",
};
export function zaloPatches(event, type, ownId = "", names = new Map()) {
  const d = event?.data;
  const mine = !!event?.isSelf || (!!ownId && String(d?.uidFrom) === ownId);
  const threadId = String(
    !event?.isGroup && mine && d?.idTo ? d.idTo : (event?.threadId ?? ""),
  );
  const kind = event?.isGroup ? "group" : "user";
  const sourceTime = Number(d?.ts);
  if (!threadId || !Number.isSafeInteger(sourceTime) || sourceTime <= 0)
    return [];
  if (type === "recall") {
    const sourceId =
      sourceID(d?.content?.globalMsgId) ?? sourceID(d?.realMsgId);
    return sourceId
      ? [{ threadId, kind, sourceId, operation: "recall", sourceTime }]
      : [];
  }
  if (type === "reaction") {
    const icon = d?.content?.rIcon;
    const body =
      d?.content?.rType === -1
        ? ""
        : (emojiByReactionIcon[icon] ?? emojiByIcon[icon]);
    if (body === undefined) return [];
    return (d?.content?.rMsg ?? []).flatMap((r) => {
      const sourceId = sourceID(r.gMsgID);
      return sourceId
        ? [
            {
              threadId,
              kind,
              sourceId,
              operation: "reaction",
              eventId: String(
                d.actionId || d.msgId || d.cliMsgId || `${sourceTime}:${icon}`,
              ).slice(0, 128),
              actorId: String(d.uidFrom ?? ""),
              actorName: String(
                mine
                  ? "Bạn"
                  : names.get(`user:${d.uidFrom}`) || d.dName || "Thành viên",
              ).slice(0, 256),
              mine,
              body,
              sourceTime,
            },
          ]
        : [];
    });
  }
  return [];
}
