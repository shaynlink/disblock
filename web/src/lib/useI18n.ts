import type { Locale } from "../i18n/locales.ts";
import { createContext, useContext } from "react";
import { APP_COPY, type AppCopy } from "./i18nCopy.ts";

export interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  copy: AppCopy;
}

export const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => {},
  copy: APP_COPY.en,
});

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
