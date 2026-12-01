import { createContext, useContext } from "react";
import { APP_COPY, type AppCopy, type AppLocale } from "./i18nCopy.ts";

export interface I18nContextValue {
  locale: AppLocale;
  setLocale: (locale: AppLocale) => void;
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
