import { useCallback, useSyncExternalStore } from "react";

export function useConversationMuted(expiresAt = 0) {
  const subscribe = useCallback((notify: () => void) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule() {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        notify();
        return;
      }
      timer = setTimeout(schedule, Math.min(remaining, 2_147_483_647));
    }
    if (expiresAt > Date.now()) schedule();
    return () => clearTimeout(timer);
  }, [expiresAt]);
  const isMuted = useCallback(() => expiresAt === -1 || expiresAt > Date.now(), [expiresAt]);
  return useSyncExternalStore(subscribe, isMuted, isMuted);
}
