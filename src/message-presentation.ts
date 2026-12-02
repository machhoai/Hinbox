import emojiRegex from "emoji-regex";
import type { Message } from "./contracts";

const mediaPlaceholder =
  /^\[(?:media|image|photo|video|audio|file|sticker|hình ảnh|ảnh|âm thanh|tin nhắn thoại|nhãn dán|tệp đính kèm)\]$/iu;

export function callMessageBody(message: Message, conversationKind: string, title: string): string {
  const missed = /^Cuộc gọi (thoại|video) nhỡ$/u.exec(message.body);
  if (!missed) return message.body;

  const medium = missed[1];
  if (conversationKind === "group") {
    if (message.selfSent) return `Cuộc gọi ${medium} nhóm của bạn không được trả lời`;
    return message.senderName && message.senderName !== "Thành viên"
      ? `Cuộc gọi ${medium} nhóm nhỡ từ ${message.senderName}`
      : `Cuộc gọi ${medium} nhóm nhỡ`;
  }
  return message.selfSent
    ? `${title} đã nhỡ cuộc gọi ${medium} từ bạn`
    : `Bạn đã nhỡ cuộc gọi ${medium} từ ${title}`;
}

export function messageBody(message: Message): string {
  if (
    message.rich?.attachments.length &&
    mediaPlaceholder.test(message.body.trim())
  ) {
    return "";
  }
  return message.body;
}

export function isStandaloneMedia(message: Message): boolean {
  return (
    !message.rich?.recalled &&
    !!message.rich?.attachments.length &&
    !messageBody(message).trim()
  );
}

export function standaloneMessageEmoji(message: Message): string | undefined {
  const { rich } = message;
  if (
    message.contentType !== "text" ||
    message.mentions?.length ||
    rich?.recalled ||
    rich?.attachments.length ||
    rich?.linkPreviews?.length ||
    rich?.replyText
  ) return;

  const text = message.body.trim();
  return emojiRegex().exec(text)?.[0] === text ? text : undefined;
}
