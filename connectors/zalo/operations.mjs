import { readFile, stat } from "node:fs/promises";
import { imageSize } from "image-size";
import { executeReaction } from "./reactions.mjs";
import { providerStyles, validStyles } from "./styles.mjs";
import {
  MAX_MEDIA_BYTES,
  fetchMedia,
  writeDownloaded,
  sourceID,
} from "../protocol/media.mjs";
const icons = {
  "👍": "/-strong",
  "❤️": "/-heart",
  "😂": ":>",
  "😮": ":o",
  "😢": ":-((",
  "😡": ":-h",
  "": "",
};
export async function imageMetadata(path) {
  const bytes = await readFile(path);
  if (bytes.length > MAX_MEDIA_BYTES) throw Error("MEDIA_TOO_LARGE");
  const { width, height } = imageSize(bytes);
  if (!width || !height || width > 38400 || height > 38400)
    throw Error("INVALID_IMAGE");
  return { width, height, size: bytes.length };
}
export async function executeZaloOperation(api, frame, fetcher, signal) {
  const result = {
    operationId: frame.id,
    state: "failed",
    providerId: null,
    errorCode: null,
  };
  let mutation = false;
  const type = frame.threadKind === "group" ? 1 : 0;
  try {
    if (
      !/^[0-9a-f-]{36}$/i.test(frame.id ?? "") ||
      !/^[0-9A-Za-z_-]{1,64}$/.test(frame.threadId ?? "") ||
      !["user", "group"].includes(frame.threadKind) ||
      typeof frame.body !== "string" ||
      Buffer.byteLength(frame.body) > 32000
    )
      return { ...result, errorCode: "invalid_media" };
    signal.throwIfAborted();
    if (frame.operation === "download") {
      const bytes = await fetchMedia(
        frame.descriptor?.url,
        "zalo",
        fetcher,
        signal,
      );
      signal.throwIfAborted();
      await writeDownloaded(frame.destination, bytes);
      result.state = "accepted";
      return result;
    }
    let response;
    if (frame.operation === "read") {
      const messages = (frame.readMessages ?? [])
        .flatMap((r) => {
          const value = r.context?.read ?? r.context?.quote;
          if (!value?.cliMsgId || !value?.uidFrom) return [];
          return [
            {
              ...value,
              idTo:
                value.idTo || (type === 1 ? frame.threadId : api.getOwnId()),
            },
          ];
        })
        .slice(0, 100);
      if (!messages.length) return { ...result, errorCode: "context_missing" };
      for (let i = 0; i < messages.length; i += 50)
        await api.sendSeenEvent(messages.slice(i, i + 50), type);
      return { ...result, state: "accepted" };
    }
    if (frame.operation === "album") {
      if (
        !Array.isArray(frame.files) ||
        frame.files.length < 2 ||
        frame.files.length > 10
      )
        return { ...result, errorCode: "invalid_media" };
      const sources = [];
      for (const file of frame.files) {
        if (file.kind !== "image")
          return { ...result, errorCode: "invalid_media" };
        const info = await stat(file.path);
        if (
          !info.isFile() ||
          info.size !== file.size ||
          info.size > MAX_MEDIA_BYTES
        )
          throw Error("INVALID_MEDIA");
        const metadata = await imageMetadata(file.path);
        const bytes = await readFile(file.path);
        sources.push({
          data: bytes,
          filename: file.name,
          metadata: {
            totalSize: bytes.length,
            width: metadata.width,
            height: metadata.height,
          },
        });
      }
      signal.throwIfAborted();
      mutation = true;
      response = await api.sendMessage(
        { msg: frame.body || "", attachments: sources },
        frame.threadId,
        type,
      );
      if (response?.attachment?.length !== frame.files.length)
        return { ...result, state: "unknown", errorCode: "provider_failed" };
    } else if (frame.operation === "media") {
      const f = frame.file;
      const info = await stat(f.path);
      if (
        !info.isFile() ||
        info.size <= 0 ||
        info.size > MAX_MEDIA_BYTES ||
        info.size !== f.size
      )
        throw Error("INVALID_MEDIA");
      const bytes = await readFile(f.path);
      const metadata =
        f.kind === "image"
          ? await imageMetadata(f.path)
          : { size: bytes.length, width: f.width, height: f.height };
      const source = {
        data: bytes,
        filename: f.name,
        metadata: {
          totalSize: bytes.length,
          width: metadata.width,
          height: metadata.height,
        },
      };
      if (["video", "audio"].includes(f.kind)) {
        const uploads = await api.uploadAttachment(
          [source],
          frame.threadId,
          type,
        );
        signal.throwIfAborted();
        const upload = uploads.find((r) => r.fileUrl);
        if (!upload) {
          result.errorCode = "upload_failed";
          return result;
        }
        if (f.kind === "audio") {
          mutation = true;
          response = await api.sendVoice(
            { voiceUrl: upload.fileUrl },
            frame.threadId,
            type,
          );
        } else {
          if (!frame.thumbnailPath) {
            result.errorCode = "invalid_media";
            return result;
          }
          const thumbBytes = await readFile(frame.thumbnailPath);
          const thumbMeta = await imageMetadata(frame.thumbnailPath);
          const thumbs = await api.uploadAttachment(
            [
              {
                data: thumbBytes,
                filename: "thumbnail.jpg",
                metadata: {
                  totalSize: thumbBytes.length,
                  width: thumbMeta.width,
                  height: thumbMeta.height,
                },
              },
            ],
            frame.threadId,
            type,
          );
          signal.throwIfAborted();
          const thumb = thumbs.find((r) => r.fileType === "image");
          if (!thumb) {
            result.errorCode = "upload_failed";
            return result;
          }
          mutation = true;
          response = await api.sendVideo(
            {
              videoUrl: upload.fileUrl,
              thumbnailUrl: thumb.normalUrl,
              duration: Math.round(f.seconds * 1000),
              width: f.width,
              height: f.height,
              msg: frame.body || "",
            },
            frame.threadId,
            type,
          );
        }
      } else {
        mutation = true;
        response = await api.sendMessage(
          { msg: frame.body || "", attachments: [source] },
          frame.threadId,
          type,
        );
      }
    } else if (frame.operation === "reply") {
      if (frame.styles !== undefined && !validStyles(frame.body, frame.styles))
        return result;
      if (!frame.context?.quote?.cliMsgId) {
        result.errorCode = "context_missing";
        return result;
      }
      mutation = true;
      response = await api.sendMessage(
        {
          msg: frame.body,
          quote: frame.context.quote,
          ...(frame.styles?.length
            ? { styles: providerStyles(frame.body, frame.styles) }
            : {}),
        },
        frame.threadId,
        type,
      );
    } else if (frame.operation === "reaction") {
      if (
        !frame.context?.cliMsgId ||
        (!frame.reactionPlan && icons[frame.body] === undefined)
      ) {
        result.errorCode = "context_missing";
        return result;
      }
      mutation = true;
      response = await executeReaction(
        api,
        frame,
        {
          data: {
            msgId: frame.targetMessageId,
            cliMsgId: frame.context.cliMsgId,
          },
          threadId: frame.threadId,
          type,
        },
        signal,
      );
    } else if (frame.operation === "recall") {
      if (!frame.context?.cliMsgId) {
        result.errorCode = "context_missing";
        return result;
      }
      mutation = true;
      response = await api.undo(
        { msgId: frame.targetMessageId, cliMsgId: frame.context.cliMsgId },
        frame.threadId,
        type,
      );
    } else if (frame.operation === "sticker") {
      if (!frame.context?.sticker) {
        result.errorCode = "context_missing";
        return result;
      }
      mutation = true;
      response = await api.sendSticker(
        frame.context.sticker,
        frame.threadId,
        type,
      );
    } else {
      result.errorCode = "unsupported";
      return result;
    }
    const id = sourceID(
      response?.message?.msgId ??
        response?.attachment?.[0]?.msgId ??
        response?.msgId,
    );
    if (["reaction", "recall"].includes(frame.operation)) {
      result.state = "accepted";
      result.providerId = null;
    } else {
      result.providerId = id;
      result.state = id ? "accepted" : "unknown";
    }
  } catch (error) {
    result.state =
      frame.operation === "download"
        ? signal.aborted
          ? "cancelled"
          : "failed"
        : mutation
          ? "unknown"
          : "failed";
    result.errorCode = signal.aborted
      ? "cancelled"
      : frame.operation === "download"
        ? "download_failed"
        : mutation
          ? "provider_failed"
          : "invalid_media";
    if (error?.code === "ENOSPC") {
      result.state = "failed";
      result.errorCode = "disk_full";
    }
  }
  return result;
}
