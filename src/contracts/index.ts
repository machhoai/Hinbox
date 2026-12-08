import { z } from "zod";
import { ZaloStyles } from "../zalo-format";
export const AvatarSchema = z
  .object({
    id: z.string().uuid().nullable(),
    fileId: z.string().uuid().nullable(),
    state: z.enum(["idle", "pending", "fetching", "ready", "unavailable"]),
    reason: z
      .enum([
        "missing_metadata",
        "no_photo",
        "invalid_identity",
        "invalid_url",
        "metadata_failed",
        "download_failed",
        "rate_limited",
        "invalid_image",
        "disk_full",
        "storage_failed",
      ])
      .nullable()
      .optional(),
    group: z
      .object({
        total: z.number().int().min(1).max(2000),
        members: z
          .array(
            z.object({
              name: z.string(),
              fileId: z.string().uuid().nullable(),
            }),
          )
          .min(1)
          .max(4),
        loading: z.boolean(),
      })
      .optional(),
  })
  .strict();
export const ConversationMuteSchema = z
  .object({
    expiresAt: z.number().int().min(-1),
    syncState: z.enum(["local", "synced", "queued", "sending", "unconfirmed"]),
  })
  .strict();
export type MuteChoice =
  | "unmute"
  | "forever"
  | "minutes15"
  | "hour1"
  | "hours4"
  | "hours8"
  | "hours24"
  | "morning";

export const ConversationSchema = z
  .object({
    id: z.string(),
    platform: z.enum(["messenger", "zalo"]),
    title: z.string(),
    originalTitle: z.string().optional(),
    preview: z.string(),
    previewSenderName: z.string().nullable().optional(),
    previewSelfSent: z.boolean().nullable().optional(),
    updatedAt: z.number().int(),
    unread: z.number().int().nonnegative(),
    markedUnread: z.boolean().optional(),
    notificationMute: ConversationMuteSchema.optional(),
    kind: z.enum(["user", "group"]),
    fixture: z.boolean(),
  })
  .strict();
export const MentionSchema = z
  .object({
    uid: z.string().regex(/^(?:-1|[1-9][0-9]{0,31})$/),
    pos: z.number().int().nonnegative(),
    len: z.number().int().min(2),
  })
  .strict();
export type Mention = z.infer<typeof MentionSchema>;
const AttachmentSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    kind: z.string(),
    mime: z.string().nullable(),
    size: z.number().nullable(),
    state: z.string(),
    fileId: z.string().uuid().nullable(),
    errorCode: z.string().nullable().optional(),
  })
  .strict();

export const MessengerReadMarkerSchema = z
  .object({
    readerKey: z.string(),
    messageId: z.string(),
    name: z.string(),
    readAt: z.number().int().positive().nullable(),
    sentAt: z.number().int().positive().nullable().optional(),
    authorMessageId: z.string().nullable().optional(),
  })
  .strict();
export type MessengerReadMarker = z.infer<typeof MessengerReadMarkerSchema>;

export const MessageSchema = z
  .object({
    id: z.string(),
    body: z.string(),
    mentions: z.array(MentionSchema).max(100).optional(),
    mentionNames: z.record(z.string(), z.string()).optional(),
    sourceTime: z.number().int(),
    selfSent: z.boolean(),
    deliveryState: z.enum(["sent", "delivered", "read"]).nullable().optional(),
    readBy: z
      .object({
        names: z.array(z.string()),
        unknownCount: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
    contentType: z.string(),
    rich: z
      .object({
        contextAvailable: z.boolean(),
        attachments: z.array(AttachmentSchema.extend({ preview: AttachmentSchema.optional() })),
        zaloStyles: ZaloStyles.optional(),
        linkPreviews: z
          .array(
            z
              .object({
                url: z.string().url(),
                title: z.string(),
                description: z.string(),
                thumbnailId: z.string().uuid().nullable(),
                thumbnail: AttachmentSchema.optional(),
              })
              .strict(),
          )
          .max(4)
          .optional(),
        reactions: z.array(
          z
            .object({
              emoji: z.string(),
              count: z.number(),
              mine: z.boolean(),
              myCount: z.number().int().nonnegative().optional(),
              people: z.array(z.string()),
            })
            .strict(),
        ),
        replyTo: z.string().nullable(),
        replyText: z.string().nullable(),
        edited: z.boolean(),
        recalled: z.boolean(),
      })
      .strict()
      .optional(),
    senderName: z.string().max(1024).optional(),
    senderKey: z.string().nullable().optional(),
    fixture: z.boolean(),
  })
  .strict();
export const ConversationCursorSchema = z
  .object({
    updatedAt: z.number().int().nonnegative(),
    id: z.string().min(1).max(128),
  })
  .strict();
export const ConversationPageSchema = z
  .object({
    conversations: z.array(ConversationSchema),
    next: ConversationCursorSchema.nullable(),
  })
  .strict();
export type ConversationCursor = z.infer<typeof ConversationCursorSchema>;
export const SnapshotSchema = z
  .object({
    version: z.literal(1),
    schemaVersion: z.number().int(),
    conversations: z.array(ConversationSchema),
    conversationNext: ConversationCursorSchema.nullable().optional(),
    storageMode: z.literal("sqlite_plaintext_dpapi_secrets"),
    fixtureCount: z.number().int(),
  })
  .strict();
export const DiagnosticsSchema = z
  .object({
    version: z.literal(1),
    fixture: z.literal(true),
    heartbeat: z.boolean(),
    checkpoint: z.boolean(),
    vaultLargeBlob: z.boolean(),
    shutdown: z.boolean(),
    providerConnected: z.literal(false),
  })
  .strict();
export type Conversation = z.infer<typeof ConversationSchema>;
export type Message = z.infer<typeof MessageSchema>;
export const OutboxSchema = z.array(
  z
    .object({
      id: z.string().uuid(),
      createdAt: z.number().optional(),
      body: z.string(),
      state: z.enum(["queued", "sending", "accepted", "failed", "unknown"]),
      providerId: z.string().nullable(),
      echoed: z.boolean(),
      zaloStyles: ZaloStyles.optional(),
    })
    .strict(),
);
export type OutboxItem = z.infer<typeof OutboxSchema>[number];
export type Snapshot = z.infer<typeof SnapshotSchema>;
export type Diagnostics = z.infer<typeof DiagnosticsSchema>;
export const ConnectionSchema = z
  .object({
    decrypted: z.number().int().nonnegative().optional(),
    failures: z.number().int().nonnegative().optional(),
    encryptedEvents: z.number().int().nonnegative().optional(),
    version: z.literal(2),
    platform: z.enum(["zalo", "messenger"]),
    phase: z.enum([
      "idle",
      "connecting",
      "qr",
      "scanned",
      "connected",
      "disconnected",
      "expired",
      "declined",
      "error",
      "auth_required",
    ]),
    qr: z
      .string()
      .max(1000030)
      .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/)
      .nullable(),
    displayName: z.string().max(1024).nullable(),
    received: z.number().int().nonnegative(),
    hasSession: z.boolean(),
    errorCode: z.enum(["connector_failed", "browser_unavailable"]).nullable(),
    historyState: z
      .enum(["idle", "waiting", "loading", "ready", "partial", "empty"])
      .default("idle"),
    historyRestoreState: z
      .enum(["idle", "loading", "ready", "failed", "unconfirmed"])
      .optional(),
  })
  .strict();
export type Connection = z.infer<typeof ConnectionSchema>;
