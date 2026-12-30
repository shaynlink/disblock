/** The language of the dashboard. Apart from its texts, so public pages read it without them. */
import { type Locale, closestLocale, isLocale } from "../i18n/locales.ts";

export const UI_LOCALE_STORAGE_KEY = "disblock_ui_locale";

/** The language picked before, else the browser's first one Disblock speaks, else English. */
export function readStoredLocale(): Locale {
  if (typeof window === "undefined") {
    return "en";
  }
  try {
    const saved = window.localStorage.getItem(UI_LOCALE_STORAGE_KEY);
    if (saved && isLocale(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors.
  }
  for (const language of window.navigator.languages ?? []) {
    const locale = closestLocale(language);
    if (locale) {
      return locale;
    }
  }
  return "en";
}

export function persistLocale(locale: Locale): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(UI_LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage access errors.
  }
}
