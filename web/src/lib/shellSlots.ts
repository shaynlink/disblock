import { createContext, useContext } from "react";

/** DOM nodes in the app shell that pages fill through portals (see `AppChrome.tsx` and `BotSwitcher.tsx`). */
export interface ShellSlots {
  crumbs: HTMLElement | null;
  actions: HTMLElement | null;
  sidebarBot: HTMLElement | null;
  /** The sidebar is an icon rail (the block editor, from the md breakpoint up). */
  sidebarCollapsed: boolean;
}

export const ShellSlotsContext = createContext<ShellSlots>({
  crumbs: null,
  actions: null,
  sidebarBot: null,
  sidebarCollapsed: false,
});

export function useShellSlots(): ShellSlots {
  return useContext(ShellSlotsContext);
}
