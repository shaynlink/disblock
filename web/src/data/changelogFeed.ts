// Shared by the site, Worker and deployment checks. Only public feed URLs go to the hub.
export const CHANGELOG_FEEDS = {
  en: "/blog/changelog/rss.xml",
  fr: "/fr/blog/changelog/rss.xml",
};

/** The feed for a reader of `locale`: releases are written in English and French only. */
export function changelogFeedLocale(locale: string) {
  return locale === "fr" ? "fr" : "en";
}

export function changelogFeedPath(locale: string): string {
  return CHANGELOG_FEEDS[changelogFeedLocale(locale)];
}

export function changelogFeedLabel(locale: string, label: string): string {
  const language = changelogFeedLocale(locale);
  return language === locale ? label : `${label} (${language.toUpperCase()})`;
}

export const WEBSUB_HUB = "https://pubsubhubbub.appspot.com/";
