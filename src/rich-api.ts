import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import type { Message } from "./contracts";
import type { ZaloStyle } from "./zalo-format";

export async function saveMessageAttachment(
  file: NonNullable<Message["rich"]>["attachments"][number],
  download: () => Promise<void>,
  active: () => boolean = () => true,
) {
  if (file.state !== "ready") {
    await download();
    let ready = false;
    for (let i = 0; i < 300 && active(); i++) {
      const current = await richApi.attachment(file.id);
      if (current.state === "ready") {
        ready = true;
        break;
      }
      if (["failed", "recalled"].includes(current.state))
        throw { code: current.errorCode ?? "download_failed" };
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    if (!active()) return;
    if (!ready) throw Error("download timeout");
  }
  await richApi.save(file.id);
}

const FileSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    mime: z.string(),
    kind: z.string(),
    size: z.number(),
  })
  .strict();
export type StagedFile = z.infer<typeof FileSchema> & {
  width?: number;
  height?: number;
  seconds?: number;
  thumbnailId?: string;
};
const CapabilitySchema = z
  .object({
    album: z.boolean(),
    media: z.boolean(),
    reply: z.boolean(),
    reaction: z.boolean(),
    edit: z.boolean(),
    recall: z.boolean(),
    sticker: z.boolean(),
    maxBytes: z.number(),
    cancelUpload: z.literal("queued_only"),
    cancelDownload: z.boolean(),
    mentionMode: z.enum(["none", "person", "full"]).optional(),
  })
  .strict();
export type Capabilities = z.infer<typeof CapabilitySchema>;
const OperationSchema = z
  .object({
    id: z.string().uuid(),
    operation: z.string(),
    targetId: z.string().nullable(),
    body: z.string(),
    state: z.enum([
      "queued",
      "sending",
      "accepted",
      "failed",
      "unknown",
      "cancelled",
    ]),
    errorCode: z.string().nullable(),
    echoed: z.boolean(),
  })
  .strict();
export type RichOperation = z.infer<typeof OperationSchema>;
export type Action =
  | "media"
  | "album"
  | "download"
  | "reply"
  | "reaction"
  | "edit"
  | "recall"
  | "sticker";
export const mediaURL = (id: string) => convertFileSrc(id, "uim");
export const mediaThumbnailURL = (id: string, attachmentId: string) =>
  `${mediaURL(id)}/thumbnail/${encodeURIComponent(attachmentId)}`;
export function attachmentPreviewURL(
  file: NonNullable<Message["rich"]>["attachments"][number],
) {
  if (file.kind === "sticker" && file.state === "ready" && file.fileId)
    return mediaURL(file.fileId);
  if (file.preview?.state === "ready" && file.preview.fileId)
    return mediaURL(file.preview.fileId);
  if (file.kind === "image" && file.state === "ready" && file.fileId)
    return mediaThumbnailURL(file.fileId, file.id);
}
export const richApi = {
  openMessageLink: async (messageId: string, index: number) => {
    await invoke("g3_open_message_link", { version: 1, messageId, index });
  },
  visibleMedia: async (
    conversationId: string | null,
    attachmentIds: string[],
  ) => {
    await invoke("g3_visible_media", {
      version: 1,
      conversationId,
      attachmentIds,
    });
  },
  retention: async (days: number) => {
    await invoke("g3_set_retention", { version: 1, days });
  },
  reveal: async (attachmentId: string) => {
    await invoke("g3_reveal", { version: 1, attachmentId });
  },
  attachment: async (attachmentId: string) =>
    z
      .object({
        id: z.string(),
        name: z.string(),
        kind: z.string(),
        mime: z.string().nullable(),
        size: z.number().nullable(),
        state: z.string(),
        fileId: z.string().nullable(),
        errorCode: z.string().nullable().optional(),
      })
      .parse(await invoke("g3_attachment", { version: 1, attachmentId })),
  read: async (conversationId: string, throughMessageId: string) => {
    await invoke("read_conversation", {
      version: 1,
      conversationId,
      throughMessageId,
    });
  },
  album: async (
    conversationId: string,
    files: StagedFile[],
    clientId: string,
  ) =>
    z
      .string()
      .uuid()
      .parse(
        await invoke("g3_queue", {
          input: {
            version: 1,
            conversationId,
            clientId,
            operation: "album",
            targetId: null,
            body: "",
            fileId: null,
            thumbnailId: null,
            width: 0,
            height: 0,
            seconds: 0,
            files: files.map((f) => f.id),
          },
        }),
      ),
  capabilities: async (conversationId: string) =>
    CapabilitySchema.parse(
      await invoke("g3_capabilities", { version: 1, conversationId }),
    ),
  operations: async (conversationId: string) =>
    z
      .array(OperationSchema)
      .parse(await invoke("g3_operations", { version: 1, conversationId })),
  pick: async (imagesOnly = false) =>
    z
      .array(FileSchema)
      .parse(await invoke("g3_pick_media", { version: 1, imagesOnly })),
  stage: async (blob: Blob, thumbnail = false) => {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(Error("read"));
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.readAsDataURL(blob);
    });
    return FileSchema.parse(
      await invoke("g3_stage_blob", {
        version: 1,
        data,
        mime: blob.type.split(";")[0],
        thumbnail,
      }),
    );
  },
  queue: async (
    conversationId: string,
    operation: Action,
    targetId: string | null,
    body = "",
    file?: StagedFile,
    clientId: string = crypto.randomUUID(),
    styles?: ZaloStyle[],
  ) =>
    z
      .string()
      .uuid()
      .parse(
        await invoke("g3_queue", {
          ...(styles?.length ? { styles } : {}),
          input: {
            version: 1,
            conversationId,
            clientId,
            operation,
            targetId,
            body,
            fileId: file?.id ?? null,
            thumbnailId: file?.thumbnailId ?? null,
            width: file?.width ?? 0,
            height: file?.height ?? 0,
            seconds: file?.seconds ?? 0,
          },
        }),
      ),
  cancel: async (id: string) => {
    await invoke("g3_cancel", { version: 1, id });
  },
  save: async (attachmentId: string) => {
    await invoke("g3_export", { version: 1, attachmentId });
  },
  cache: async () =>
    z
      .object({
        bytes: z.number(),
        fileCount: z.number(),
        quota: z.number().nullable(),
        freeBytes: z.number().nullable(),
        ttlSeconds: z.number(),
      })
      .strict()
      .parse(await invoke("g3_cache_status", { version: 1 })),
  clear: async () => {
    await invoke("g3_clear_cache", { version: 1 });
  },
};

export async function inspectMedia(file: StagedFile): Promise<StagedFile> {
  if (file.kind === "image") {
    const image = new Image();
    image.src = mediaURL(file.id);
    await image.decode();
    return { ...file, width: image.naturalWidth, height: image.naturalHeight };
  }
  if (file.kind !== "video" && file.kind !== "audio") return file;
  const element = document.createElement(
    file.kind === "video" ? "video" : "audio",
  );
  element.preload = "auto";
  element.crossOrigin = "anonymous";
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("metadata")), 15000);
      element.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      element.onerror = () => {
        clearTimeout(timer);
        reject(Error("metadata"));
      };
      element.src = mediaURL(file.id);
    });
    if (!Number.isFinite(element.duration) || element.duration <= 0)
      throw Error("duration");
    if (element instanceof HTMLVideoElement) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(480, element.videoWidth);
      canvas.height = Math.round(
        (canvas.width * element.videoHeight) / element.videoWidth,
      );
      canvas
        .getContext("2d")
        ?.drawImage(element, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(Error("thumbnail"))),
          "image/jpeg",
          0.75,
        ),
      );
      const thumbnail = await richApi.stage(blob, true);
      return {
        ...file,
        width: element.videoWidth,
        height: element.videoHeight,
        seconds: element.duration,
        thumbnailId: thumbnail.id,
      };
    }
    return { ...file, seconds: element.duration };
  } finally {
    element.removeAttribute("src");
    element.load();
  }
}
