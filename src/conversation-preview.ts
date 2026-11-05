import type { Conversation } from "./contracts";

export function conversationPreview(conversation: Conversation): string {
  if (!conversation.preview) return "";
  if (conversation.previewSelfSent) return `Bạn: ${conversation.preview}`;
  if (conversation.kind === "group" && conversation.previewSelfSent === false) {
    return `${conversation.previewSenderName?.trim() || "Người gửi chưa rõ"}: ${conversation.preview}`;
  }
  return conversation.preview;
}
