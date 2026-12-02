import { createContext, useContext } from "react";

/** DOM nodes in the app shell that pages fill through portals (see `AppChrome.tsx`). */
export interface ShellSlots {
  crumbs: HTMLElement | null;
  actions: HTMLElement | null;
  sidebarBot: HTMLElement | null;
}

export const ShellSlotsContext = createContext<ShellSlots>({
  crumbs: null,
  actions: null,
  sidebarBot: null,
});

export function useShellSlots(): ShellSlots {
  return useContext(ShellSlotsContext);
}
