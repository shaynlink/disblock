import { createContext, useContext } from "react";
import { type AppLocale, type CopySourceLocale } from "./appLocales.ts";
import { APP_COPY, type AppCopy } from "./i18nCopy.ts";

export interface I18nContextValue {
  /** The currently available copy pack. Legacy bilingual content uses this key. */
  locale: CopySourceLocale;
  /** The user's selected Discord locale, including a locale awaiting its copy pack. */
  selectedLocale?: AppLocale;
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
