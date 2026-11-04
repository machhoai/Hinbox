// Do not request history on socket-open: zca-js receives its cipher key afterwards.
export function bootstrapHistory(
  listener,
  onState,
  {
    userType = 0,
    groupType = 1,
    timeoutMs = 20000,
    maxPages = 5,
    keyReady = false,
  } = {},
) {
  let stage = "key",
    timer;
  const cursors = new Map(),
    pages = new Map();
  let limited = false;
  let returnedMessages = 0;
  const request = (type, cursor) => {
    clearTimeout(timer);
    pages.set(type, (pages.get(type) ?? 0) + 1);
    if (cursor === undefined) listener.requestOldMessages(type);
    else listener.requestOldMessages(type, cursor);
    timer = setTimeout(() => {
      limited = true;
      if (stage === "user") {
        stage = "group";
        onState("partial");
        request(groupType);
      } else {
        stage = "done";
        onState("partial");
      }
    }, timeoutMs);
  };
  const key = () => {
    if (stage !== "key") return;
    stage = "user";
    onState("loading");
    request(userType);
  };
  const batches = new Set();
  const old = (_messages, type) => {
    if (stage === "done" || stage === "key") return;
    batches.add(type);
    if (
      (stage === "user" && type !== userType) ||
      (stage === "group" && type !== groupType)
    )
      return;
    returnedMessages += _messages.length;
    const ids = _messages
      .map((message) => String(message?.data?.msgId ?? ""))
      .filter((id) => /^\d{1,128}$/.test(id));
    const cursor = ids.length
      ? ids.reduce((a, b) => (BigInt(a) < BigInt(b) ? a : b))
      : null;
    if (
      cursor &&
      cursors.get(type) !== cursor &&
      (pages.get(type) ?? 0) < maxPages
    ) {
      cursors.set(type, cursor);
      request(type, cursor);
      return;
    }
    if (cursor) limited = true;
    if (stage === "user" && type === userType) {
      stage = "group";
      request(groupType);
    } else if (stage === "group" && type === groupType) {
      stage = "done";
      clearTimeout(timer);
      onState(
        batches.has(userType) && !limited
          ? returnedMessages
            ? "ready"
            : "empty"
          : "partial",
      );
    }
  };
  listener.on("cipher_key", key);
  listener.on("old_messages", old);
  onState("waiting");
  if (keyReady) key();
  return () => {
    clearTimeout(timer);
    listener.off("cipher_key", key);
    listener.off("old_messages", old);
  };
}
