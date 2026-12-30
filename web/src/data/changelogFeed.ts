// Shared by the site, Worker and deployment checks. Only public feed URLs go to the hub.
export const CHANGELOG_FEEDS = {
  en: "/blog/changelog/rss.xml",
  fr: "/fr/blog/changelog/rss.xml",
};

/** The feed for a reader of `locale`: releases are written in English and French only. */
export function changelogFeedPath(locale: string): string {
  return locale === "fr" ? CHANGELOG_FEEDS.fr : CHANGELOG_FEEDS.en;
}

export const WEBSUB_HUB = "https://pubsubhubbub.appspot.com/";
