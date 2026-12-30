import { BLOG_COPY } from "../data/blogData.ts";
import { BLOG_META, BLOG_SLUGS_BY_DATE } from "../data/blogMeta.ts";
import { blogPostsIn } from "../data/blogPostsAll.ts";
import { blogPostPageKind, localeUrl } from "../data/publicRoutes.ts";
import { DEFAULT_LOCALE, LOCALE_META, type Locale } from "../i18n/locales.ts";
import { translated } from "../i18n/catalog.ts";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function rfc822Date(isoDate: string): string {
  return new Date(`${isoDate}T09:00:00Z`).toUTCString();
}

/** Where the RSS feed is written relative to `dist/`: `blog/rss.xml`, `fr/blog/rss.xml`, `es/blog/rss.xml`. */
export function rssFilePath(locale: Locale): string {
  return `${LOCALE_META[locale].routePrefix.slice(1)}${locale === DEFAULT_LOCALE ? "" : "/"}blog/rss.xml`;
}

export function rssUrl(siteUrl: string, locale: Locale): string {
  return `${siteUrl.replace(/\/+$/, "")}/${rssFilePath(locale)}`;
}

/** RSS 2.0 feed with `atom:link` self for one language's blog posts, newest first. */
export function rssXml(siteUrl: string, locale: Locale): string {
  const base = siteUrl.replace(/\/+$/, "");
  const copy = translated(BLOG_COPY, "blogPage", locale);
  const posts = blogPostsIn(locale);
  const latestPublished = BLOG_META[BLOG_SLUGS_BY_DATE[0]!].published;
  const selfUrl = rssUrl(base, locale);
  const blogUrl = localeUrl(base, locale, "blog");

  const items = BLOG_SLUGS_BY_DATE.map((slug) => {
    const post = posts[slug];
    const meta = BLOG_META[slug];
    const url = localeUrl(base, locale, blogPostPageKind(slug));
    const categories = meta.tags
      .map((tag) => `      <category>${escapeXml(copy.tags[tag])}</category>`)
      .join("\n");

    return [
      `    <item>`,
      `      <title>${escapeXml(post.title)}</title>`,
      `      <link>${escapeXml(url)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
      `      <pubDate>${escapeXml(rfc822Date(meta.published))}</pubDate>`,
      `      <description>${escapeXml(post.summary)}</description>`,
      categories,
      `    </item>`,
    ].join("\n");
  }).join("\n");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">`,
    `  <channel>`,
    `    <title>${escapeXml(copy.rss.title)}</title>`,
    `    <link>${escapeXml(blogUrl)}</link>`,
    `    <description>${escapeXml(copy.rss.description)}</description>`,
    `    <language>${escapeXml(LOCALE_META[locale].htmlLang)}</language>`,
    `    <lastBuildDate>${escapeXml(rfc822Date(latestPublished))}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />`,
    items,
    `  </channel>`,
    `</rss>`,
    ``,
  ].join("\n");
}
