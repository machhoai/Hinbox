// Some phones emit transfer_error after announcing a usable archive. Preserve
// the validated download; never infer successful synchronization from that event.
export function transferLifecycle(onFailure, onWarning, graceMs = 2000) {
  let announced = false,
    finished = false,
    timer;
  return {
    announce() {
      if (finished) return false;
      announced = true;
      clearTimeout(timer);
      return true;
    },
    phoneError(code) {
      if (finished) return;
      onWarning(code);
      if (announced) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!finished && !announced) {
          finished = true;
          onFailure();
        }
      }, graceMs);
    },
    close() {
      finished = true;
      clearTimeout(timer);
    },
  };
}
