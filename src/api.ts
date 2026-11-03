import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import {
  SnapshotSchema,
  MessageSchema,
  DiagnosticsSchema,
  ConnectionSchema,
} from "./contracts";

function requireDesktop() {
  if (!isTauri())
    throw new Error(
      "Mở ứng dụng desktop để dùng cơ sở dữ liệu và kiểm tra hệ thống.",
    );
}
export const api = {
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
  async disconnectZalo(forget = false) {
    requireDesktop();
    return ConnectionSchema.parse(
      await invoke("disconnect_zalo", { version: 1, forget }),
    );
  },
  async snapshot() {
    requireDesktop();
    return SnapshotSchema.parse(await invoke("get_snapshot", { version: 1 }));
  },
  async fixture() {
    requireDesktop();
    return SnapshotSchema.parse(await invoke("load_fixture", { version: 1 }));
  },
  async messages(conversationId: string) {
    return z
      .array(MessageSchema)
      .parse(await invoke("get_messages", { version: 1, conversationId }));
  },
  async draft(conversationId: string) {
    return z
      .string()
      .parse(await invoke("get_draft", { version: 1, conversationId }));
  },
  async saveDraft(conversationId: string, body: string) {
    await invoke("save_draft", { input: { version: 1, conversationId, body } });
  },
  async diagnostics() {
    requireDesktop();
    return DiagnosticsSchema.parse(
      await invoke("run_diagnostics", { version: 1 }),
    );
  },
};
export function errorText(error: unknown) {
  if (error && typeof error === "object" && "code" in error) {
    const code = String(error.code);
    const messages: Record<string, string> = {
      storage_failed: "Không thể truy cập dữ liệu trên máy.",
      vault_failed: "Không thể mở kho phiên Windows.",
      protocol_rejected: "Connector không đúng hợp đồng.",
      connector_timeout: "Connector không phản hồi đúng hạn.",
      connector_unavailable: "Chưa tìm thấy Node.js hoặc sidecar kiểm thử.",
      invalid_request: "Yêu cầu không hợp lệ.",
    };
    return messages[code] ?? "Không thể hoàn tất thao tác.";
  }
  // Do not display arbitrary upstream errors or payloads.
  return error instanceof Error &&
    error.message.startsWith("Mở ứng dụng desktop")
    ? error.message
    : "Không thể hoàn tất thao tác. Hãy thử lại.";
}
