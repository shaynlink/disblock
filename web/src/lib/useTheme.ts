import { createContext, useContext } from "react";

/** The signed-in app's colour theme, from the Disblock design system. */
export type AppTheme = "night" | "day";

export const APP_THEMES: readonly AppTheme[] = ["night", "day"];

const THEME_STORAGE_KEY = "disblock_theme";

export function readStoredTheme(): AppTheme {
  if (typeof window === "undefined") {
    return "night";
  }
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "night" || saved === "day") {
      return saved;
    }
  } catch {
    // Ignore storage access errors.
  }
  return "night";
}

export function persistTheme(theme: AppTheme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors.
  }
}

export interface ThemeContextValue {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
}

export const ThemeContext = createContext<ThemeContextValue>({
  theme: "night",
  setTheme: () => {},
});

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
