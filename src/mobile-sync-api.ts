import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
const schema = z.object({
  phase: z.enum([
    "idle",
    "preparing",
    "requesting_phone",
    "authenticating",
    "waiting_phone",
    "downloading",
    "staged",
    "decoding",
    "mapping",
    "preview",
    "importing",
    "complete",
    "failed",
    "cancelled",
  ]),
  bytes: z.number().nonnegative(),
  processed: z.number().nonnegative(),
  errorCode: z.string().nullable().optional(),
  preview: z
    .object({
      matchedConversations: z.number(),
      eligible: z.number(),
      duplicates: z.number(),
      excluded: z.number(),
      createsConversations: z.boolean(),
      archiveMessages: z.number().default(0),
      archiveThreads: z.number().default(0),
    })
    .nullable(),
});
export type MobileSyncView = z.infer<typeof schema>;
export const mobileSyncApi = {
  resume: async () =>
    schema.parse(await invoke("resume_mobile_sync", { version: 1 })),
  status: async () =>
    schema.parse(await invoke("get_mobile_sync", { version: 1 })),
  start: async () =>
    schema.parse(await invoke("start_mobile_sync", { version: 1 })),
  cancel: async () => {
    await invoke("cancel_mobile_sync", { version: 1 });
  },
  apply: async () => {
    await invoke("apply_mobile_sync", { version: 1 });
  },
};
