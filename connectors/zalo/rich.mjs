import { normalizeZaloMessage } from "./normalize.mjs";
import { incomingMentions } from "./mentions.mjs";
import { incomingStyles } from "./styles.mjs";
import { emojiByReactionIcon } from "./reactions.mjs";
import { mediaURL, sourceID } from "../protocol/media.mjs";
export function zaloReceipts(event, state, ownId) {
  const d = event?.data ?? {},
    kind = event?.type === 1 ? "group" : "user",
    threadId = String(event?.threadId ?? "");
  const sourceIds = [
    ...new Set([sourceID(d.msgId), sourceID(d.realMsgId)]),
  ].filter(Boolean);
  if (!threadId || !sourceIds.length) return [];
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
    for (const sourceId of sourceIds)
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
      for (const sourceId of sourceIds)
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

function webLink(value) {
  if (typeof value !== "string" || value.length > 2048 || /[\r\n\t]/.test(value))
    return null;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function callRecord(action, content, parameters) {
  const type = Number(parameters.calltype) === 1 ? "video" : "thoại";
  if (action === "recommened.misscall") {
    // Zalo uses the same action for missed, declined and cancelled calls.
    const reason = Number(parameters.reason);
    if (reason === 3) return `Cuộc gọi ${type} bị từ chối`;
    if (reason === 4 || reason === 5) return `Cuộc gọi ${type} đã hủy`;
    if (reason === 1) return `Cuộc gọi ${type} · Máy bận`;
    return `Cuộc gọi ${type} nhỡ`;
  }
  const seconds = Number(parameters.duration ?? content.duration);
  if (Number.isSafeInteger(seconds) && seconds > 0) {
    const tail = String(seconds % 60).padStart(2, "0");
    const minutes = Math.floor(seconds / 60);
    const clock = minutes < 60 ? `${minutes}:${tail}` :
      `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${tail}`;
    return `Gọi ${type} ${clock}`;
  }
  if (action === "recommened.receivecall") return `Cuộc gọi ${type} đến`;
  if (action === "recommened.calling") return `Cuộc gọi ${type} đi`;
  return `Cuộc gọi ${type}`;
}

function noticeText(content, parameters, names, ownId) {
  const template = parameters.msg?.vi ?? parameters.msg?.en;
  if (typeof template === "string" && template.trim()) {
    const text = template.replace(/%(\d+)\$s/g, (placeholder, position) => {
      const item = parameters.highLightsV2?.[Number(position) - 1];
      if (item?.type !== 0) return placeholder;
      if (ownId && String(item.uid) === String(ownId)) return "Bạn";
      const name = (!item.ignoreNickname && names?.get(`user:${item.uid}`)) || item.dpn;
      return typeof name === "string" && name.trim() ? name : placeholder;
    });
    if (!/%\d+\$s/.test(text)) return text;
  }
  return typeof content.title === "string" && !/%\d+\$s/.test(content.title)
    ? content.title : "";
}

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
  let parameters =
    content?.params && typeof content.params === "object" ? content.params : {};
  if (typeof content?.params === "string" && content.params.length < 16384) {
    try {
      parameters = JSON.parse(content.params) ?? {};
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
  if (base.contentType === "text" && base.body === content) {
    const styles = incomingStyles(
      base.body,
      d.textProperties ?? d.propertyExt?.textProperties ?? d.styles ?? d.propertyExt,
    );
    if (styles) context.zaloStyles = styles;
  }
  if (
    base.kind === "group" &&
    base.contentType === "text" &&
    base.body === content
  ) {
    const mentions = incomingMentions(base.body, d.mentions);
    if (mentions.length) context.mentions = mentions;
  }
  if (Buffer.byteLength(JSON.stringify(context)) > 60000) context.quote = null;
  if (context.zaloStyles && Buffer.byteLength(JSON.stringify(context)) > 60000) delete context.zaloStyles;
  const attachments = [];
  const action = content?.action;
  if (d.msgType === "chat.recommended" && [
    "recommened.misscall", "recommened.calling", "recommened.receivecall", "recommened.calltime",
  ].includes(action)) {
    base.contentType = "call";
    base.body = callRecord(action, content, parameters);
  }
  if (action === "msginfo.actionlist" && typeof content === "object") {
    const notice = noticeText(content, parameters, names, ownId);
    if (notice.trim()) {
      base.contentType = "system";
      base.body = Array.from(notice.trim()).slice(0, 8000).join("");
    }
  }
  if (d.msgType === "chat.link" || (d.msgType === "chat.recommended" && action === "recommened.link")) {
    const url = webLink(content?.href ?? content);
    if (url) {
      const preview = {
        url,
        title: typeof parameters.mediaTitle === "string" && parameters.mediaTitle.trim()
          ? parameters.mediaTitle.slice(0, 256) : typeof content?.title === "string" && !webLink(content.title)
            ? content.title.slice(0, 256) : "",
        description: typeof content?.description === "string" ? content.description.slice(0, 1024) : "",
      };
      if (typeof content?.thumb === "string" && content.thumb.length <= 4096) {
        try {
          const thumbnail = mediaURL(content.thumb, "zalo");
          preview.thumbnailKey = "link-preview:0";
          attachments.push({
            sourceKey: preview.thumbnailKey,
            name: "Ảnh xem trước",
            kind: "image",
            mime: null,
            size: null,
            descriptor: { type: "url", url: thumbnail },
          });
        } catch {
          // A text preview still works if the platform did not supply a CDN thumbnail.
        }
      }
      context.linkPreviews = [preview];
      base.contentType = "text";
      if (typeof content !== "string") base.body = url;
    }
  }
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
