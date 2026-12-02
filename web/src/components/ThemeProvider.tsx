import { type ReactNode, useCallback, useLayoutEffect, useMemo, useState } from "react";
import { type AppTheme, ThemeContext, persistTheme, readStoredTheme } from "../lib/useTheme.ts";

/**
 * Applies the app theme to <html> while the signed-in app is mounted. Landing and legal pages
 * render without `data-theme`, so they keep their own tokens.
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
      delete root.dataset.theme;
    };
  }, [theme]);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
