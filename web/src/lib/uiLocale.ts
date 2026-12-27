/** The language of the dashboard. Apart from its texts, so public pages read it without them. */
import type { AppLocale } from "./i18nCopy.ts";

const UI_LOCALE_STORAGE_KEY = "disblock_ui_locale";

export function readStoredLocale(): AppLocale {
  if (typeof window === "undefined") {
    return "en";
  }
  try {
    const saved = window.localStorage.getItem(UI_LOCALE_STORAGE_KEY);
    if (saved === "fr" || saved === "en") {
      return saved;
    }
  } catch {
    // Ignore storage access errors.
  }
  return "en";
}

export function persistLocale(locale: AppLocale): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(UI_LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage access errors.
  }
}
