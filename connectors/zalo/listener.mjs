import { bootstrapHistory } from "./history.mjs";
// zca-js owns its bounded retry delays and endpoint rotation. A new socket must
// obtain a new cipher key before requesting catch-up history again.
export function startListener(listener, status, fail) {
  let cleanup;
  listener.on("connected", () => {
    cleanup?.();
    cleanup = bootstrapHistory(listener, (history) =>
      status("connected", `history_${history}`),
    );
    status("connected");
  });
  listener.on("disconnected", () => {
    cleanup?.();
    cleanup = undefined;
    status("connecting", "history_waiting");
  });
  listener.on("error", () => status("connecting"));
  listener.on("closed", fail);
  listener.start({ retryOnClose: true });
  return () => {
    cleanup?.();
    listener.stop();
  };
}
