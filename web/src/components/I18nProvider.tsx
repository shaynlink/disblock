import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { APP_COPY, type AppLocale } from "../lib/i18nCopy.ts";
import { persistLocale, readStoredLocale } from "../lib/uiLocale.ts";
import { I18nContext } from "../lib/useI18n.ts";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(readStoredLocale);

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
    persistLocale(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      copy: APP_COPY[locale],
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
