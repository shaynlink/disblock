import { type ReactNode, useCallback, useLayoutEffect, useMemo, useState } from "react";
import {
  type AppTheme,
  DEFAULT_THEME,
  ThemeContext,
  persistTheme,
  readStoredTheme,
} from "../lib/useTheme.ts";

/**
 * Applies the signed-in user's theme to <html> while the app is mounted, then puts back the
 * default Night theme that the landing and legal pages use.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(readStoredTheme);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    persistTheme(next);
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    return () => {
      root.dataset.theme = DEFAULT_THEME;
    };
  }, [theme]);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
