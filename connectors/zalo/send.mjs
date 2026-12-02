import { validMentions } from "./mentions.mjs";
import { providerStyles, validStyles } from "./styles.mjs";

// No retries after entering the provider: exceptions can follow remote acceptance.
export async function sendText(api, frame) {
  if (
    !api ||
    !/^[0-9a-f-]{36}$/i.test(frame.id ?? "") ||
    !/^[0-9A-Za-z_-]{1,64}$/.test(frame.threadId ?? "") ||
    !["user", "group"].includes(frame.threadKind) ||
    typeof frame.body !== "string" ||
    !frame.body.trim() ||
    Buffer.byteLength(frame.body, "utf8") > 32000 ||
    (frame.styles !== undefined && !validStyles(frame.body, frame.styles)) ||
    (frame.mentions !== undefined &&
      (frame.threadKind !== "group" ||
        !validMentions(frame.body, frame.mentions)))
  ) {
    return {
      kind: "send_result",
      id: frame.id,
      state: "failed",
      providerId: null,
    };
  }
  try {
    const result = await api.sendMessage(
      frame.mentions?.length || frame.styles?.length
        ? {
            msg: frame.body,
            ...(frame.mentions?.length ? { mentions: frame.mentions } : {}),
            ...(frame.styles?.length
              ? { styles: providerStyles(frame.body, frame.styles) }
              : {}),
          }
        : frame.body,
      frame.threadId,
      frame.threadKind === "group" ? 1 : 0,
    );
    const id = result?.message?.msgId;
    const providerId =
      typeof id === "string"
        ? id
        : Number.isSafeInteger(id)
          ? String(id)
          : null;
    return {
      kind: "send_result",
      id: frame.id,
      state: providerId ? "accepted" : "unknown",
      providerId,
    };
  } catch {
    return {
      kind: "send_result",
      id: frame.id,
      state: "unknown",
      providerId: null,
    };
  }
}
