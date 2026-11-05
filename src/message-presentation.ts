import type { Message } from "./contracts";

const mediaPlaceholder =
  /^\[(?:media|image|photo|video|audio|file|sticker|hình ảnh|ảnh|âm thanh|tin nhắn thoại|nhãn dán|tệp đính kèm)\]$/iu;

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
