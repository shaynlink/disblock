/** The languages Disblock speaks, and how each is written, formatted and addressed. */

export const DEFAULT_LOCALE = "en" as const;
/** Every language Discord speaks. Its two English locales, `en-GB` and `en-US`, share `en`. */
export const SUPPORTED_LOCALES = [
  "en",
  "fr",
  "id",
  "da",
  "de",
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

export type Locale = (typeof SUPPORTED_LOCALES)[number];
/** The languages written in the code; the others are translated from them, in `src/i18n/`. */
export type SourceLocale = "en" | "fr";
export type TranslatedLocale = Exclude<Locale, SourceLocale>;

export const TRANSLATED_LOCALES = SUPPORTED_LOCALES.filter(
  (locale): locale is TranslatedLocale => locale !== "en" && locale !== "fr",
);

export function isSourceLocale(locale: Locale): locale is SourceLocale {
  return locale === "en" || locale === "fr";
}
export interface LocaleMeta {
  code: Locale;
  /** Its name, in itself. */
  label: string;
  shortLabel: string;
  htmlLang: string;
  hreflang: string;
  ogLocale: string;
  /** What dates and numbers are formatted with. */
  intl: string;
  /** Route prefix inside React Router ("" for default locale, "/fr" for French). */
  routePrefix: string;
  /** Landing route path inside React Router (without trailing slash except root). */
  routePath: string;
  /** Canonical pathname on disk / CDN (trailing slash on locale directories). */
  canonicalPath: string;
}

function meta(
  code: Locale,
  label: string,
  shortLabel: string,
  intl: string,
  ogLocale: string,
  segment: string,
): LocaleMeta {
  return {
    code,
    label,
    shortLabel,
    htmlLang: code,
    hreflang: code,
    ogLocale,
    intl,
    routePrefix: segment ? `/${segment}` : "",
    routePath: segment ? `/${segment}` : "/",
    canonicalPath: segment ? `/${segment}/` : "/",
  };
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: meta("en", "English", "EN", "en-GB", "en_US", ""),
  fr: meta("fr", "Français", "FR", "fr-FR", "fr_FR", "fr"),
  id: meta("id", "Bahasa Indonesia", "ID", "id-ID", "id_ID", "id"),
  da: meta("da", "Dansk", "DA", "da-DK", "da_DK", "da"),
  de: meta("de", "Deutsch", "DE", "de-DE", "de_DE", "de"),
  "es-ES": meta("es-ES", "Español (España)", "ES", "es-ES", "es_ES", "es"),
  "es-419": meta("es-419", "Español (Latinoamérica)", "ES-419", "es-419", "es_LA", "es-419"),
  hr: meta("hr", "Hrvatski", "HR", "hr-HR", "hr_HR", "hr"),
  it: meta("it", "Italiano", "IT", "it-IT", "it_IT", "it"),
  lt: meta("lt", "Lietuvių", "LT", "lt-LT", "lt_LT", "lt"),
  hu: meta("hu", "Magyar", "HU", "hu-HU", "hu_HU", "hu"),
  nl: meta("nl", "Nederlands", "NL", "nl-NL", "nl_NL", "nl"),
  no: meta("no", "Norsk", "NO", "nb-NO", "nb_NO", "no"),
  pl: meta("pl", "Polski", "PL", "pl-PL", "pl_PL", "pl"),
  "pt-BR": meta("pt-BR", "Português (Brasil)", "PT-BR", "pt-BR", "pt_BR", "pt-br"),
  ro: meta("ro", "Română", "RO", "ro-RO", "ro_RO", "ro"),
  fi: meta("fi", "Suomi", "FI", "fi-FI", "fi_FI", "fi"),
  "sv-SE": meta("sv-SE", "Svenska", "SV", "sv-SE", "sv_SE", "sv"),
  vi: meta("vi", "Tiếng Việt", "VI", "vi-VN", "vi_VN", "vi"),
  tr: meta("tr", "Türkçe", "TR", "tr-TR", "tr_TR", "tr"),
  cs: meta("cs", "Čeština", "CS", "cs-CZ", "cs_CZ", "cs"),
  el: meta("el", "Ελληνικά", "EL", "el-GR", "el_GR", "el"),
  bg: meta("bg", "Български", "BG", "bg-BG", "bg_BG", "bg"),
  ru: meta("ru", "Русский", "RU", "ru-RU", "ru_RU", "ru"),
  uk: meta("uk", "Українська", "UK", "uk-UA", "uk_UA", "uk"),
  hi: meta("hi", "हिन्दी", "HI", "hi-IN", "hi_IN", "hi"),
  th: meta("th", "ไทย", "TH", "th-TH", "th_TH", "th"),
  "zh-CN": meta("zh-CN", "简体中文", "ZH", "zh-CN", "zh_CN", "zh-cn"),
  ja: meta("ja", "日本語", "JA", "ja-JP", "ja_JP", "ja"),
  "zh-TW": meta("zh-TW", "繁體中文", "ZH-TW", "zh-TW", "zh_TW", "zh-tw"),
  ko: meta("ko", "한국어", "KO", "ko-KR", "ko_KR", "ko"),
};

const LOCALE_BY_SEGMENT: ReadonlyMap<string, Locale> = new Map(
  SUPPORTED_LOCALES.map((locale) => [LOCALE_META[locale].routePrefix.slice(1), locale]),
);

/** The language of a URL's first segment: `es` → `es-ES`. English has none. */
export function localeOfSegment(segment: string): Locale | null {
  return segment ? (LOCALE_BY_SEGMENT.get(segment) ?? null) : null;
}

/** The language of a Discord locale, or of a browser's: `en-US` → `en`, `es` → `es-ES`. */
export function closestLocale(tag: string): Locale | null {
  const lower = tag.toLowerCase();
  const exact = SUPPORTED_LOCALES.find((locale) => locale.toLowerCase() === lower);
  if (exact) {
    return exact;
  }
  const language = lower.split("-")[0];
  if (language === "nb" || language === "nn") {
    return "no";
  }
  if (language === "zh") {
    return /-(tw|hk|mo|hant)/.test(lower) ? "zh-TW" : "zh-CN";
  }
  if (language === "es") {
    return lower === "es" || lower === "es-es" ? "es-ES" : "es-419";
  }
  return (
    SUPPORTED_LOCALES.find((locale) => locale.split("-")[0].toLowerCase() === language) ?? null
  );
}

export function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}
