import { useSyncExternalStore } from "react";

function subscribe(): () => void {
  return () => {};
}

/**
 * False while React hydrates prerendered markup (and on the server), true afterwards. A
 * prerendered page reads browser-only state, such as the query string, behind it so its
 * first client render matches the HTML the build wrote.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
