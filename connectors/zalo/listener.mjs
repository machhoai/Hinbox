import { bootstrapHistory } from "./history.mjs";
// zca-js owns its bounded retry delays and endpoint rotation. A new socket must
// obtain a new cipher key before requesting catch-up history again.
export function startListener(listener, status, fail) {
  let cleanup;
  let historyState = "waiting";
  const onHistory = (history) => {
    historyState = history;
    status("connected", `history_${history}`);
  };
  const sync = () => {
    if (["waiting", "loading"].includes(historyState)) return;
    cleanup?.();
    cleanup = bootstrapHistory(listener, onHistory, { keyReady: true });
  };
  listener.on("sync_history", sync);
  listener.on("connected", () => {
    cleanup?.();
    cleanup = bootstrapHistory(listener, onHistory);
    status("connected");
  });
  listener.on("disconnected", () => {
    cleanup?.();
    cleanup = undefined;
    historyState = "waiting";
    status("connecting", "history_waiting");
  });
  listener.on("error", () => status("connecting"));
  listener.on("closed", fail);
  listener.start({ retryOnClose: true });
  return () => {
    listener.off("sync_history", sync);
    cleanup?.();
    listener.stop();
  };
}
