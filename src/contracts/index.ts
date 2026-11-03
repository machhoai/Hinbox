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
export type Snapshot = z.infer<typeof SnapshotSchema>;
export type Diagnostics = z.infer<typeof DiagnosticsSchema>;
