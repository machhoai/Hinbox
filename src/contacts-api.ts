import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { ConversationSchema } from "./contracts";

const AccountSchema = z
  .object({
    id: z.string().uuid(),
    displayName: z.string(),
    active: z.boolean(),
    platform: z.enum(["zalo", "messenger"]),
  })
  .strict();
const ContactSchema = z
  .object({ id: z.string().uuid(), name: z.string(), profileName: z.string() })
  .strict();
export const ContactPageSchema = z
  .object({
    contacts: z.array(ContactSchema),
    total: z.number().int().nonnegative(),
    next: z.number().int().nonnegative().nullable(),
    lastSuccess: z.number().int().nullable(),
    syncState: z.enum(["idle", "queued", "syncing", "ready", "failed"]),
    errorCode: z
      .enum(["interrupted", "request_failed", "limited", "stalled"])
      .nullable(),
  })
  .strict();
export const OpenContactSchema = z
  .object({ conversation: ConversationSchema, accountActive: z.boolean() })
  .strict();
export type ContactAccount = z.infer<typeof AccountSchema>;
export type ContactPage = z.infer<typeof ContactPageSchema>;
export type OpenContact = z.infer<typeof OpenContactSchema>;
export type RequestDirection = "incoming" | "outgoing";
const RequestListSchema = z
  .object({
    requests: z.array(
      z
        .object({
          contactId: z.string().uuid(),
          name: z.string(),
          message: z.string(),
          sourceTime: z.number().int().nonnegative().nullable(),
        })
        .strict(),
    ),
    lastSuccess: z.number().int().nullable(),
    syncState: z.enum(["idle", "queued", "syncing", "ready", "failed"]),
  })
  .strict();
export type RequestList = z.infer<typeof RequestListSchema>;
export const contactsApi = {
  async accounts() {
    return z
      .array(AccountSchema)
      .parse(await invoke("get_contact_accounts", { version: 1 }));
  },
  async page(accountId: string, query: string, offset = 0) {
    return ContactPageSchema.parse(
      await invoke("get_contact_page", {
        version: 1,
        accountId,
        query,
        offset,
      }),
    );
  },
  async refresh(accountId: string) {
    await invoke("refresh_contacts", { version: 1, accountId });
  },
  async requests(accountId: string, direction: RequestDirection) {
    return RequestListSchema.parse(
      await invoke("get_friend_requests", { version: 1, accountId, direction }),
    );
  },
  async refreshRequests(accountId: string, direction: RequestDirection) {
    await invoke("refresh_friend_requests", {
      version: 1,
      accountId,
      direction,
    });
  },
  async open(contactId: string) {
    return OpenContactSchema.parse(
      await invoke("open_contact_chat", { version: 1, contactId }),
    );
  },
};
