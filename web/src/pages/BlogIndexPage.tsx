import { use, useEffect } from "react";
import { ArrowRight, Rss } from "lucide-react";
import { Link } from "react-router";
import { CommunityLink } from "../components/CommunityLink.tsx";
import {
  AuthLink,
  Breadcrumbs,
  PublicCta,
  PublicHero,
  PublicLayout,
  SiteBlock,
} from "../components/PublicSite.tsx";
import { BLOG_COPY, formatBlogDate, loadBlogPosts } from "../data/blogData.ts";
import {
  BLOG_META,
  BLOG_SLUGS_BY_DATE,
  BLOG_TAGS,
  type BlogTag,
  blogPostsForTag,
} from "../data/blogMeta.ts";
import {
  changelogFeedLabel,
  changelogFeedLocale,
  changelogFeedPath,
} from "../data/changelogFeed.ts";
import { readingMinutes } from "../data/docsData.ts";
import {
  type PublicPageKind,
  blogPostPageKind,
  blogTagPageKind,
  publicRoutePath,
} from "../data/publicRoutes.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { cn, siteButtonClass } from "../lib/styles.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { translated } from "../i18n/catalog.ts";

export interface BlogIndexPageProps {
  locale: Locale;
  tag?: BlogTag;
  signedIn?: boolean;
}

/** `/blog` and `/blog/tag/<tag>`: all posts or one topic, newest first. */
export function BlogIndexPage({ locale, tag, signedIn = false }: BlogIndexPageProps) {
  const posts = use(loadBlogPosts(locale));
  const copy = translated(BLOG_COPY, "blogPage", locale);
  const page: PublicPageKind = tag ? blogTagPageKind(tag) : "blog";
  const slugs = tag ? blogPostsForTag(tag) : BLOG_SLUGS_BY_DATE;
  const tagName = tag ? copy.tags[tag] : null;
  const changelog = tag === "changelog" ? copy.changelogRss : null;
  const rssHref = `${LOCALE_META[locale].routePrefix}/blog/rss.xml`;

  const seoTitle = tagName ? copy.tagPage.seoTitle(tagName) : copy.index.seo.title;
  const seoDescription = tagName
    ? copy.tagPage.seoDescription(tagName)
    : copy.index.seo.description;

  useEffect(() => {
    syncDocumentSeo(locale, page, { title: seoTitle, description: seoDescription });
  }, [locale, page, seoTitle, seoDescription]);

  const filters = [
    { key: "all", to: publicRoutePath(locale, "blog"), label: copy.index.allTags, active: !tag },
    ...BLOG_TAGS.map((item) => ({
      key: item,
      to: publicRoutePath(locale, blogTagPageKind(item)),
      label: copy.tags[item],
      active: item === tag,
    })),
  ];

  return (
    <PublicLayout locale={locale} page={page} signedIn={signedIn} section="blog">
      <PublicHero
        tone="pink"
        title={changelog?.title ?? (tagName ? copy.tagPage.title(tagName) : copy.index.hero.title)}
        subtitle={
          changelog?.description ??
          (tagName ? copy.tagPage.subtitle(tagName, slugs.length) : copy.index.hero.subtitle)
        }
        before={
          <Breadcrumbs
            locale={locale}
            items={
              tagName
                ? [
                    { label: "Disblock", to: publicRoutePath(locale, "landing") },
                    { label: copy.breadcrumb, to: publicRoutePath(locale, "blog") },
                    { label: tagName },
                  ]
                : [
                    { label: "Disblock", to: publicRoutePath(locale, "landing") },
                    { label: copy.breadcrumb },
                  ]
            }
          />
        }
      >
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {tag && (
            <Link to={publicRoutePath(locale, "blog")} className={siteButtonClass("line", "sm")}>
              {copy.tagPage.allPosts}
            </Link>
          )}
          {!changelog && (
            <a href={rssHref} className={siteButtonClass("line", "sm")}>
              <Rss aria-hidden="true" />
              <span>{copy.index.rssLabel}</span>
            </a>
          )}
          {(!tag || changelog) && (
            <a
              href={changelogFeedPath(locale)}
              hrefLang={changelogFeedLocale(locale)}
              className={siteButtonClass("line", "sm")}
            >
              <Rss aria-hidden="true" />
              <span>{changelogFeedLabel(locale, copy.changelogRss.label)}</span>
            </a>
          )}
          <CommunityLink
            locale={locale}
            source="blog_index"
            className={siteButtonClass("line", "sm")}
          />
        </div>
      </PublicHero>

      <SiteBlock above="pink" label={copy.breadcrumb} className="pt-14! sm:pt-16!">
        <section aria-label={copy.index.filterLabel} className="flex flex-wrap items-center gap-2">
          {filters.map((filter) => (
            <Link
              key={filter.key}
              to={filter.to}
              aria-current={filter.active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center rounded-lg px-3.5 text-sm font-medium transition-colors",
                filter.active ? "bg-ink text-white" : "bg-surface-3 text-ink hover:bg-line-strong",
              )}
            >
              {filter.label}
            </Link>
          ))}
        </section>

        <p className="mt-12 text-[15px] text-ink-muted">{copy.index.postsCount(slugs.length)}</p>
        <ul className="mt-4 border-t-2 border-ink">
          {slugs.map((slug) => {
            const post = posts[slug];
            const meta = BLOG_META[slug];
            return (
              <li key={slug} className="border-b border-line-strong">
                <article className="group relative grid gap-x-10 gap-y-3 py-8 has-[a.card-link:focus-visible]:outline-2 has-[a.card-link:focus-visible]:outline-offset-4 has-[a.card-link:focus-visible]:outline-focus grid-cols-1 md:grid-cols-[11rem_minmax(0,1fr)_2rem]">
                  <div className="text-sm leading-6 text-ink-muted">
                    <time dateTime={meta.published} className="block">
                      {formatBlogDate(meta.published, locale)}
                    </time>
                    {copy.post.readingTime(readingMinutes(post))}
                  </div>
                  <div>
                    <h2 className="max-w-2xl font-display text-2xl leading-[1.12] font-bold tracking-[-0.025em] text-balance text-ink sm:text-[30px]">
                      <Link
                        to={publicRoutePath(locale, blogPostPageKind(slug))}
                        className="card-link decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0 focus-visible:outline-none"
                      >
                        {post.title}
                      </Link>
                    </h2>
                    <p className="mt-3 max-w-2xl text-base leading-relaxed text-pretty text-ink-muted">
                      {post.summary}
                    </p>
                    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
                      {meta.tags.map((item) => (
                        <li key={item}>
                          <Link
                            to={publicRoutePath(locale, blogTagPageKind(item))}
                            className="relative z-1 text-sm font-medium text-spark-ink hover:underline"
                          >
                            {copy.tags[item]}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <ArrowRight
                    className="mt-1 hidden size-6 text-ink transition-transform group-hover:translate-x-1 md:block"
                    aria-hidden="true"
                  />
                </article>
              </li>
            );
          })}
        </ul>
      </SiteBlock>

      <PublicCta title={copy.cta.title} subtitle={copy.cta.subtitle}>
        <AuthLink signedIn={signedIn} label={copy.cta.button} className={siteButtonClass("ink")} />
        <Link to={publicRoutePath(locale, "templates")} className={siteButtonClass("line")}>
          {copy.cta.templates}
          <ArrowRight aria-hidden="true" />
        </Link>
      </PublicCta>
    </PublicLayout>
  );
}
