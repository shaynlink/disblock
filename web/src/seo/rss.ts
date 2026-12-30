import { BLOG_COPY, type BlogPost } from "../data/blogData.ts";
import { BLOG_META, BLOG_SLUGS_BY_DATE, type BlogSlug } from "../data/blogMeta.ts";
import { blogPostsIn } from "../data/blogPostsAll.ts";
import { changelogFeedPath, WEBSUB_HUB } from "../data/changelogFeed.ts";
import { releases } from "../data/releasePosts.ts";
import { blogPostPageKind, blogTagPageKind, localeUrl } from "../data/publicRoutes.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { translated } from "../i18n/catalog.ts";

type Feed = "blog" | "changelog";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function publicationTime(slug: BlogSlug): string {
  const { published, publishedAt } = BLOG_META[slug];
  return new Date(publishedAt ?? `${published}T09:00:00Z`).toUTCString();
}

// RSS descriptions contain HTML. Escape the plain text before encoding that HTML as XML.
function releaseDescription(post: BlogPost): string {
  const items = post.sections.flatMap((section) =>
    section.blocks.flatMap((block) => (block.type === "list" ? block.items : [])),
  );
  return `<p>${escapeXml(post.summary)}</p><ul>${items.map((line) => `<li>${escapeXml(line)}</li>`).join("")}</ul>`;
}

/** Where a feed is written relative to `dist/`: `blog/rss.xml`, `fr/blog/rss.xml`, `es/blog/rss.xml`. */
export function rssFilePath(locale: Locale, feed: Feed = "blog"): string {
  return feed === "changelog"
    ? changelogFeedPath(locale).slice(1)
    : `${LOCALE_META[locale].routePrefix}/blog/rss.xml`.slice(1);
}

export function rssUrl(siteUrl: string, locale: Locale, feed: Feed = "blog"): string {
  return `${siteUrl.replace(/\/+$/, "")}/${rssFilePath(locale, feed)}`;
}

/**
 * A feed in a language, the changelog's in English or French. Its subscription URL stays valid
 * before the first published release.
 */
export function rssXml(siteUrl: string, locale: Locale, feed: Feed = "blog"): string {
  const base = siteUrl.replace(/\/+$/, "");
  const copy = translated(BLOG_COPY, "blogPage", locale);
  const changelog = feed === "changelog";
  const channel = changelog ? copy.changelogRss : copy.rss;
  const posts = blogPostsIn(locale);
  const slugs = changelog ? releases.map((entry) => entry.slug) : BLOG_SLUGS_BY_DATE;
  const selfUrl = rssUrl(base, locale, feed);
  const blogUrl = localeUrl(
    base,
    locale,
    changelog && releases.length ? blogTagPageKind("changelog") : "blog",
  );

  const items = slugs
    .map((slug) => {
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
        `      <pubDate>${publicationTime(slug)}</pubDate>`,
        `      <description>${escapeXml(changelog ? releaseDescription(post) : post.summary)}</description>`,
        categories,
        `    </item>`,
      ].join("\n");
    })
    .join("\n");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">`,
    `  <channel>`,
    `    <title>${escapeXml(channel.title)}</title>`,
    `    <link>${escapeXml(blogUrl)}</link>`,
    `    <description>${escapeXml(channel.description)}</description>`,
    `    <language>${escapeXml(LOCALE_META[locale].htmlLang)}</language>`,
    ...(slugs[0] ? [`    <lastBuildDate>${publicationTime(slugs[0])}</lastBuildDate>`] : []),
    `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />`,
    ...(changelog ? [`    <atom:link href="${WEBSUB_HUB}" rel="hub" />`, "    <ttl>1</ttl>"] : []),
    items,
    `  </channel>`,
    `</rss>`,
    ``,
  ].join("\n");
}
