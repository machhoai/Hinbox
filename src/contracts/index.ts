import { z } from "zod";
export const ConversationSchema = z
  .object({
    id: z.string(),
    platform: z.enum(["messenger", "zalo"]),
    title: z.string(),
    preview: z.string(),
    updatedAt: z.number().int(),
    unread: z.number().int().nonnegative(),
    kind: z.enum(["user", "group"]),
    fixture: z.boolean(),
  })
  .strict();
export const MessageSchema = z
  .object({
    id: z.string(),
    body: z.string(),
    sourceTime: z.number().int(),
    selfSent: z.boolean(),
    contentType: z.string(),
    fixture: z.boolean(),
  })
  .strict();
export const SnapshotSchema = z
  .object({
    version: z.literal(1),
    schemaVersion: z.number().int(),
    conversations: z.array(ConversationSchema),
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
      body: z.string(),
      state: z.enum(["queued", "sending", "accepted", "failed", "unknown"]),
      providerId: z.string().nullable(),
      echoed: z.boolean(),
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
    ]),
    qr: z
      .string()
      .max(1000030)
      .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/)
      .nullable(),
    displayName: z.string().max(1024).nullable(),
    received: z.number().int().nonnegative(),
    hasSession: z.boolean(),
    errorCode: z.enum(["connector_failed"]).nullable(),
    historyState: z
      .enum(["idle", "waiting", "loading", "ready", "partial"])
      .default("idle"),
  })
  .strict();
export type Connection = z.infer<typeof ConnectionSchema>;
