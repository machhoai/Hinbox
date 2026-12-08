import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import { ZaloStyles, type ZaloStyle } from "./zalo-format";
import {
  SnapshotSchema,
  ConversationPageSchema,
  ConversationSchema,
  ConversationMuteSchema,
  MessageSchema,
  MessengerReadMarkerSchema,
  ConnectionSchema,
  OutboxSchema,
  MentionSchema,
  type Mention,
  type MuteChoice,
  type Snapshot,
} from "./contracts";
export type InboxSnapshot = Snapshot & { supplementalConversationIds?: string[] };
// Keep writes ordered even if a conversation pane unmounts and opens again.
const draftWrites = new Map<string, Promise<void>>();

function requireDesktop() {
  if (!isTauri())
    throw new Error(
      "Mở ứng dụng desktop để dùng cơ sở dữ liệu và kiểm tra hệ thống.",
    );
}
export const api = {
  async messengerReadMarkers(conversationId: string) {
    requireDesktop();
    return z
      .array(MessengerReadMarkerSchema)
      .parse(
        await invoke("get_messenger_read_markers", {
          version: 1,
          conversationId,
        }),
      );
  },
  async conversationMembers(conversationId: string) {
    requireDesktop();
    return z
      .array(
        z
          .object({
            sourceId: z.string(),
            name: z.string(),
            profileName: z.string(),
            contactId: z.string().optional(),
            isSelf: z.boolean().optional(),
          })
          .strict(),
      )
      .parse(
        await invoke("get_conversation_members", {
          version: 1,
          conversationId,
        }),
      );
  },
  async testRecovery(platform: "zalo" | "messenger") {
    await invoke("test_connection_recovery", { version: 1, platform });
  },
  async notificationPreview() {
    requireDesktop();
    return z
      .boolean()
      .parse(await invoke("get_notification_preview", { version: 1 }));
  },
  async setNotificationPreview(enabled: boolean) {
    requireDesktop();
    await invoke("set_notification_preview", { version: 1, enabled });
  },
  async notificationsEnabled() {
    requireDesktop();
    return z.boolean().parse(await invoke("get_notifications", { version: 1 }));
  },
  async setNotifications(enabled: boolean) {
    requireDesktop();
    await invoke("set_notifications", { version: 1, enabled });
  },
  async doNotDisturbEnabled() {
    requireDesktop();
    return z.boolean().parse(await invoke("get_do_not_disturb", { version: 1 }));
  },
  async setDoNotDisturb(enabled: boolean) {
    requireDesktop();
    await invoke("set_do_not_disturb", { version: 1, enabled });
  },
  async fetchMessengerHistory(conversationId: string, before: number) {
    await invoke("fetch_messenger_history", {
      version: 1,
      conversationId,
      before,
    });
  },
  async refreshRecentMessengerMessages(conversationId: string) {
    await invoke("refresh_recent_messenger_messages", {
      version: 1,
      conversationId,
    });
  },
  async messengerConnection() {
    requireDesktop();
    return ConnectionSchema.parse(
      await invoke("get_messenger_connection", { version: 1 }),
    );
  },
  async connectMessenger() {
    requireDesktop();
    return ConnectionSchema.parse(
      await invoke("connect_messenger", { version: 1 }),
    );
  },
  async disconnectMessenger(forget = false) {
    requireDesktop();
    return ConnectionSchema.parse(
      await invoke("disconnect_messenger", { version: 1, forget }),
    );
  },
  async restoreMessengerHistory(pin: string) {
    requireDesktop();
    await invoke("restore_messenger_history", { version: 1, pin });
  },
  async outbox(conversationId: string) {
    return OutboxSchema.parse(
      await invoke("get_outbox", { version: 1, conversationId }),
    );
  },
  async updateOutbox(
    conversationId: string,
    id: string,
    action: "retry" | "delete",
  ) {
    await invoke("update_outbox", { version: 1, conversationId, id, action });
  },
  async queueText(
    conversationId: string,
    body: string,
    clientId: string,
    mentions?: Mention[],
    styles?: ZaloStyle[],
  ) {
    await draftWrites.get(conversationId)?.catch(() => {});
    return z
      .string()
      .uuid()
      .parse(
        await invoke("queue_text", {
          input: { version: 1, conversationId, body },
          clientId,
          ...(mentions?.length ? { mentions } : {}),
          ...(styles?.length ? { styles } : {}),
        }),
      );
  },
  async connection() {
    requireDesktop();
    return ConnectionSchema.parse(
      await invoke("get_connection", { version: 1 }),
    );
  },
  async connectZalo() {
    requireDesktop();
    return ConnectionSchema.parse(await invoke("connect_zalo", { version: 1 }));
  },
  async syncZalo() {
    requireDesktop();
    await invoke("sync_zalo", { version: 1 });
  },
  async disconnectZalo(forget = false) {
    requireDesktop();
    return ConnectionSchema.parse(
      await invoke("disconnect_zalo", { version: 1, forget }),
    );
  },
  async snapshot(pages = 1, included: readonly string[] = []): Promise<InboxSnapshot> {
    requireDesktop();
    const snapshot = SnapshotSchema.parse(
      await invoke("get_snapshot", { version: 1 }),
    );
    let next = snapshot.conversationNext;
    const conversations = new Map(snapshot.conversations.map((c) => [c.id, c]));
    for (let i = 1; i < pages && next; i++) {
      const page = ConversationPageSchema.parse(
        await invoke("get_conversation_page", { version: 1, before: next }),
      );
      for (const row of page.conversations)
        if (!conversations.has(row.id)) conversations.set(row.id, row);
      next = page.next;
    }
    const missing = [...new Set(included)].filter(id => !conversations.has(id));
    const supplementalConversationIds: string[] = [];
    for (let i = 0; i < missing.length; i += 200) {
      const rows = z.array(ConversationSchema).parse(
        await invoke("get_conversations_by_id", { version: 1, ids: missing.slice(i, i + 200) }),
      );
      for (const row of rows) {
        conversations.set(row.id, row);
        supplementalConversationIds.push(row.id);
      }
    }
    return {
      ...snapshot,
      conversations: [...conversations.values()],
      conversationNext: next,
      ...(supplementalConversationIds.length ? { supplementalConversationIds } : {}),
    };
  },
  async messages(conversationId: string) {
    return z
      .array(MessageSchema)
      .parse(await invoke("get_messages", { version: 1, conversationId }));
  },
  async sharedMediaPage(
    conversationId: string,
    kind: string,
    before: string | null = null,
  ) {
    return z.array(MessageSchema).parse(
      await invoke("get_shared_media_page", {
        version: 1,
        conversationId,
        kind,
        before,
      }),
    );
  },
  async draft(conversationId: string) {
    await draftWrites.get(conversationId)?.catch(() => {});
    return z
      .string()
      .parse(await invoke("get_draft", { version: 1, conversationId }));
  },
  async messagePage(conversationId: string, before: string) {
    return z.array(MessageSchema).parse(
      await invoke("get_message_page", {
        version: 1,
        conversationId,
        before,
      }),
    );
  },
  async markReadLocal(conversationId: string) {
    await invoke("mark_read_local", { version: 1, conversationId });
  },
  async markUnreadLocal(conversationId: string) {
    await invoke("mark_unread_local", { version: 1, conversationId });
  },
  async setConversationMute(conversationId: string, choice: MuteChoice) {
    const now = new Date();
    const morning = new Date(now);
    morning.setHours(8, 0, 0, 0);
    if (morning <= now) morning.setDate(morning.getDate() + 1);
    return ConversationMuteSchema.parse(
      await invoke("set_conversation_mute", {
        version: 1,
        conversationId,
        choice,
        morning: choice === "morning" ? morning.getTime() : null,
      }),
    );
  },
  async mentionDraft(conversationId: string) {
    await draftWrites.get(conversationId)?.catch(() => {});
    return z
      .object({
        body: z.string(),
        mentions: z.array(MentionSchema).max(100),
        styles: ZaloStyles.optional(),
      })
      .strict()
      .parse(await invoke("get_mention_draft", { version: 1, conversationId }));
  },
  async saveDraft(
    conversationId: string,
    body: string,
    mentions?: Mention[],
    styles?: ZaloStyle[],
  ) {
    const previous = draftWrites.get(conversationId) ?? Promise.resolve();
    const pending = previous
      .catch(() => {})
      .then(() =>
        invoke<void>("save_draft", {
          input: { version: 1, conversationId, body },
          ...(mentions?.length ? { mentions } : {}),
          ...(styles?.length ? { styles } : {}),
        }),
      );
    draftWrites.set(conversationId, pending);
    try {
      await pending;
    } finally {
      if (draftWrites.get(conversationId) === pending)
        draftWrites.delete(conversationId);
    }
  },
};
export function errorText(error: unknown) {
  if (error && typeof error === "object" && "code" in error) {
    const code = String(error.code);
    const messages: Record<string, string> = {
      disk_full:
        "Ổ đĩa lưu media đã đầy. Giải phóng dung lượng hoặc dọn media trong Tài khoản.",
      storage_failed: "Không thể truy cập dữ liệu trên máy.",
      too_large: "Tệp vượt giới hạn dung lượng tải xuống.",
      media_expired: "Liên kết media không còn khả dụng trên Messenger.",
      media_source_blocked: "Nguồn media này chưa được hỗ trợ.",
      media_timeout: "Tải media quá thời gian chờ. Hãy thử lại.",
      invalid_media: "Định dạng media không hợp lệ hoặc chưa được hỗ trợ.",
      download_failed: "Không tải được media. Hãy thử lại.",
      vault_failed: "Không thể mở kho phiên Windows.",
      protocol_rejected: "Connector không đúng hợp đồng.",
      connector_timeout: "Connector không phản hồi đúng hạn.",
      connector_unavailable: "Chưa tìm thấy Node.js hoặc sidecar kiểm thử.",
      invalid_request: "Yêu cầu không hợp lệ.",
      invalid_phone: "Nhập số di động Việt Nam hợp lệ.",
      lookup_expired: "Kết quả đã hết hạn. Hãy tra cứu lại.",
    };
    return messages[code] ?? "Không thể hoàn tất thao tác.";
  }
  // Do not display arbitrary upstream errors or payloads.
  return error instanceof Error &&
    error.message.startsWith("Mở ứng dụng desktop")
    ? error.message
    : "Không thể hoàn tất thao tác. Hãy thử lại.";
}
