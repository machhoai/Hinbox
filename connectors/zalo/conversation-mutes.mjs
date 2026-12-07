import { MuteAction, ThreadType } from "zca-js";

export async function readConversationMutes(api) {
  const { chatEntries, groupChatEntries } = await api.getMute();
  const updates = [];
  for (const [entries, threadKind] of [
    [chatEntries, "user"],
    [groupChatEntries, "group"],
  ]) {
    if (!Array.isArray(entries)) throw Error("INVALID_MUTE_LIST");
    if (updates.length + entries.length > 10_000) throw Error("INVALID_MUTE_LIST");
    const seen = new Set();
    for (const { id, duration, startTime } of entries) {
      if (
        typeof id !== "string" ||
        !/^[1-9]\d{0,31}$/.test(id) ||
        seen.has(id) ||
        !Number.isSafeInteger(duration) ||
        duration < -1 ||
        duration > 2_147_483_647
      )
        throw Error("INVALID_MUTE_ROW");
      seen.add(id);
      let expiresAt = duration;
      if (duration > 0) {
        if (
          !Number.isSafeInteger(startTime) ||
          startTime < 1_000_000_000 ||
          startTime > 9_000_000_000_000
        )
          throw Error("INVALID_MUTE_START");
        const startMs =
          startTime < 10_000_000_000 ? startTime * 1000 : startTime;
        expiresAt = startMs + duration * 1000;
        if (expiresAt <= Date.now()) expiresAt = 0;
      }
      updates.push({ threadId: id, threadKind, expiresAt });
    }
  }
  return updates;
}

export async function setConversationMute(
  api,
  { threadId, threadKind, muteExpiresAt },
) {
  if (
    typeof threadId !== "string" ||
    !/^[1-9]\d{0,31}$/.test(threadId) ||
    !["user", "group"].includes(threadKind) ||
    !Number.isSafeInteger(muteExpiresAt) ||
    muteExpiresAt < -1
  )
    return null;
  const duration =
    muteExpiresAt <= 0 ? -1 : Math.ceil((muteExpiresAt - Date.now()) / 1000);
  if (muteExpiresAt > 0 && (duration <= 0 || duration > 90_000)) return null;

  await api.setMute(
    {
      action: muteExpiresAt === 0 ? MuteAction.UNMUTE : MuteAction.MUTE,
      duration,
    },
    threadId,
    threadKind === "user" ? ThreadType.User : ThreadType.Group,
  );
  const updates = await readConversationMutes(api);
  const observed =
    updates.find(
      (row) => row.threadId === threadId && row.threadKind === threadKind,
    )?.expiresAt ?? 0;
  const confirmedExpiry =
    observed === muteExpiresAt ||
    (observed > 0 &&
      muteExpiresAt > 0 &&
      Math.abs(observed - muteExpiresAt) <= 2000)
      ? observed
      : null;
  return { confirmedExpiry, updates };
}
