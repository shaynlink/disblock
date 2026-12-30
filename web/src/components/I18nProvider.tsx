import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "../i18n/locales.ts";
import { loadLocale, translated } from "../i18n/catalog.ts";
import { APP_COPY } from "../lib/i18nCopy.ts";
import { persistLocale, readStoredLocale } from "../lib/uiLocale.ts";
import { I18nContext } from "../lib/useI18n.ts";

/** The dashboard's language. A language is shown once its texts are loaded (see `main.tsx`). */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

  const picked = useRef(locale);

  const setLocale = useCallback((next: Locale) => {
    persistLocale(next);
    picked.current = next;
    // Another language picked while this one loaded is the one to show.
    void loadLocale(next).then(() => {
      if (picked.current === next) {
        setLocaleState(next);
      }
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      copy: translated(APP_COPY, "app", locale),
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
