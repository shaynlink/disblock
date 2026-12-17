import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { copySourceLocale, intlLocale } from "../lib/appLocales.ts";
import { APP_COPY, type AppLocale, persistLocale, readStoredLocale } from "../lib/i18nCopy.ts";
import { I18nContext } from "../lib/useI18n.ts";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [selectedLocale, setLocaleState] = useState<AppLocale>(readStoredLocale);
  const locale = copySourceLocale(selectedLocale);

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
    persistLocale(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = intlLocale(selectedLocale);
  }, [selectedLocale]);

  const value = useMemo(
    () => ({
      locale,
      selectedLocale,
      setLocale,
      copy: APP_COPY[selectedLocale],
    }),
    [locale, selectedLocale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
