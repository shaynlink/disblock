import { createContext, useContext } from "react";

/** The signed-in app's colour theme, from the Disblock design system. */
export type AppTheme = "night" | "day";

export const APP_THEMES: readonly AppTheme[] = ["night", "day"];

/** Set on <html> by index.html, and the only theme of the docs and the help center. */
export const DEFAULT_THEME: AppTheme = "night";

/** The only theme of the marketing pages: landing, pricing, templates, tools, blog, legal. */
export const SITE_THEME: AppTheme = "day";

const THEME_STORAGE_KEY = "disblock_theme";

export function readStoredTheme(): AppTheme {
  if (typeof window === "undefined") {
    return DEFAULT_THEME;
  }
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "night" || saved === "day") {
      return saved;
    }
  } catch {
    // Ignore storage access errors.
  }
  return DEFAULT_THEME;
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
  theme: DEFAULT_THEME,
  setTheme: () => {},
});

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
