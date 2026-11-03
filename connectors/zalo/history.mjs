// Do not request history on socket-open: zca-js receives its cipher key afterwards.
export function bootstrapHistory(
  listener,
  onState,
  { userType = 0, groupType = 1, timeoutMs = 20000 } = {},
) {
  let stage = "key",
    timer;
  const request = (type) => {
    clearTimeout(timer);
    listener.requestOldMessages(type);
    timer = setTimeout(() => {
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
    if (stage === "user" && type === userType) {
      stage = "group";
      request(groupType);
    } else if (stage === "group" && type === groupType) {
      stage = "done";
      clearTimeout(timer);
      onState(batches.has(userType) ? "ready" : "partial");
    }
  };
  listener.on("cipher_key", key);
  listener.on("old_messages", old);
  onState("waiting");
  return () => {
    clearTimeout(timer);
    listener.off("cipher_key", key);
    listener.off("old_messages", old);
  };
}
