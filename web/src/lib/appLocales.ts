/**
 * Locales accepted by Discord for application-command localizations, plus the
 * existing generic English fallback used by Disblock itself.
 *
 * This deliberately stays separate from the public site's route locales:
 * adding a dashboard language must not publish untranslated marketing, legal,
 * or SEO pages.
 */
export const APP_LOCALES = [
  "en",
  "fr",
  "id",
  "da",
  "de",
  "en-GB",
  "en-US",
  "es-ES",
  "es-419",
  "hr",
  "it",
  "lt",
  "hu",
  "nl",
  "no",
  "pl",
  "pt-BR",
  "ro",
  "fi",
  "sv-SE",
  "vi",
  "tr",
  "cs",
  "el",
  "bg",
  "ru",
  "uk",
  "hi",
  "th",
  "zh-CN",
  "ja",
  "zh-TW",
  "ko",
] as const;

export type AppLocale = (typeof APP_LOCALES)[number];
export type CopySourceLocale = "en" | "fr";

export interface AppLocaleMeta {
  /** Language name in its own language, so the chooser remains legible. */
  label: string;
  /** Compact label for the collapsed dashboard rail. */
  shortLabel: string;
}

export const APP_LOCALE_META: Record<AppLocale, AppLocaleMeta> = {
  en: { label: "English", shortLabel: "EN" },
  fr: { label: "Français", shortLabel: "FR" },
  id: { label: "Bahasa Indonesia", shortLabel: "ID" },
  da: { label: "Dansk", shortLabel: "DA" },
  de: { label: "Deutsch", shortLabel: "DE" },
  "en-GB": { label: "English, UK", shortLabel: "UK" },
  "en-US": { label: "English, US", shortLabel: "US" },
  "es-ES": { label: "Español", shortLabel: "ES" },
  "es-419": { label: "Español, LATAM", shortLabel: "LAT" },
  hr: { label: "Hrvatski", shortLabel: "HR" },
  it: { label: "Italiano", shortLabel: "IT" },
  lt: { label: "Lietuviškai", shortLabel: "LT" },
  hu: { label: "Magyar", shortLabel: "HU" },
  nl: { label: "Nederlands", shortLabel: "NL" },
  no: { label: "Norsk", shortLabel: "NO" },
  pl: { label: "Polski", shortLabel: "PL" },
  "pt-BR": { label: "Português do Brasil", shortLabel: "PT" },
  ro: { label: "Română", shortLabel: "RO" },
  fi: { label: "Suomi", shortLabel: "FI" },
  "sv-SE": { label: "Svenska", shortLabel: "SV" },
  vi: { label: "Tiếng Việt", shortLabel: "VI" },
  tr: { label: "Türkçe", shortLabel: "TR" },
  cs: { label: "Čeština", shortLabel: "CS" },
  el: { label: "Ελληνικά", shortLabel: "EL" },
  bg: { label: "български", shortLabel: "BG" },
  ru: { label: "Русский", shortLabel: "RU" },
  uk: { label: "Українська", shortLabel: "UKR" },
  hi: { label: "हिन्दी", shortLabel: "HI" },
  th: { label: "ไทย", shortLabel: "TH" },
  "zh-CN": { label: "中文", shortLabel: "简" },
  ja: { label: "日本語", shortLabel: "JA" },
  "zh-TW": { label: "繁體中文", shortLabel: "繁" },
  ko: { label: "한국어", shortLabel: "KO" },
};

export function isAppLocale(value: string): value is AppLocale {
  return (APP_LOCALES as readonly string[]).includes(value);
}

/** The current copy is curated in English and French; other packs fall back safely to English. */
export function copySourceLocale(locale: AppLocale): CopySourceLocale {
  return locale === "fr" ? "fr" : "en";
}

/** A valid BCP-47 tag for Intl. The historical `en` fallback is valid as-is. */
export function intlLocale(locale: AppLocale): string {
  return locale;
}

/**
 * Resolves browser variants (for example `de-DE` or `zh-Hant`) to one of the
 * locale keys the dashboard understands.
 */
export function preferredAppLocale(languages: readonly string[] | undefined): AppLocale {
  for (const language of languages ?? []) {
    if (isAppLocale(language)) {
      return language;
    }
    const normalized = language.replace(/_/g, "-");
    if (isAppLocale(normalized)) {
      return normalized;
    }
    const base = normalized.split("-")[0];
    if (base === "zh") {
      if (/hant|tw|hk/i.test(normalized)) {
        return "zh-TW";
      }
      return "zh-CN";
    }
    if (base === "pt") {
      return "pt-BR";
    }
    if (base === "es") {
      return "es-ES";
    }
    if (base && isAppLocale(base)) {
      return base;
    }
  }
  return "en";
}
