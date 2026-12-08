import { use, useEffect } from "react";
import { ArrowRight, Clock, Rss } from "lucide-react";
import { Link } from "react-router";
import {
  AuthLink,
  Breadcrumbs,
  PublicCta,
  PublicHero,
  PublicLayout,
} from "../components/PublicSite.tsx";
import { BLOG_COPY, formatBlogDate, loadBlogPosts } from "../data/blogData.ts";
import {
  BLOG_META,
  BLOG_SLUGS_BY_DATE,
  BLOG_TAGS,
  type BlogTag,
  blogPostsForTag,
} from "../data/blogMeta.ts";
import { readingMinutes } from "../data/docsData.ts";
import {
  LOCALE_META,
  type Locale,
  type PublicPageKind,
  blogPostPageKind,
  blogTagPageKind,
  publicRoutePath,
} from "../data/publicRoutes.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { syncDocumentSeo } from "../lib/seo.ts";

export interface BlogIndexPageProps {
  locale: Locale;
  tag?: BlogTag;
  signedIn?: boolean;
}

/** `/blog` and `/blog/tag/<tag>`: all posts or one topic, newest first. */
export function BlogIndexPage({ locale, tag, signedIn = false }: BlogIndexPageProps) {
  const posts = use(loadBlogPosts(locale));
  const copy = BLOG_COPY[locale];
  const page: PublicPageKind = tag ? blogTagPageKind(tag) : "blog";
  const slugs = tag ? blogPostsForTag(tag) : BLOG_SLUGS_BY_DATE;
  const tagName = tag ? copy.tags[tag] : null;
  const rssHref = `${LOCALE_META[locale].routePrefix}/blog/rss.xml`;

  const seoTitle = tagName ? copy.tagPage.seoTitle(tagName) : copy.index.seo.title;
  const seoDescription = tagName
    ? copy.tagPage.seoDescription(tagName)
    : copy.index.seo.description;

  useEffect(() => {
    syncDocumentSeo(locale, page, { title: seoTitle, description: seoDescription });
  }, [locale, page, seoTitle, seoDescription]);

  return (
    <PublicLayout locale={locale} page={page} signedIn={signedIn} section="blog">
      <PublicHero
        eyebrow={tagName ? copy.tagPage.eyebrow : copy.index.hero.eyebrow}
        title={tagName ? copy.tagPage.title(tagName) : copy.index.hero.title}
        subtitle={tagName ? copy.tagPage.subtitle(tagName, slugs.length) : copy.index.hero.subtitle}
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
        <div className="mt-7 flex flex-wrap items-center gap-3">
          {tag && (
            <Link to={publicRoutePath(locale, "blog")} className={appButtonClass("outline", "sm")}>
              {copy.tagPage.allPosts}
            </Link>
          )}
          <a
            href={rssHref}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-1 px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            <Rss className="size-3.5 text-spark-ink" aria-hidden="true" />
            <span>{copy.index.rssLabel}</span>
          </a>
        </div>
      </PublicHero>

      <section aria-label={copy.index.filterLabel} className="border-b border-line bg-surface-1/50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-4 sm:px-6">
          <Link
            to={publicRoutePath(locale, "blog")}
            aria-current={!tag ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              !tag
                ? "border-spark-edge bg-spark-soft text-spark-ink"
                : "border-line bg-surface-1 text-ink-muted hover:border-line-strong hover:text-ink",
            )}
          >
            {copy.index.allTags}
          </Link>
          {BLOG_TAGS.map((item) => {
            const active = item === tag;
            return (
              <Link
                key={item}
                to={publicRoutePath(locale, blogTagPageKind(item))}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-spark-edge bg-spark-soft text-spark-ink"
                    : "border-line bg-surface-1 text-ink-muted hover:border-line-strong hover:text-ink",
                )}
              >
                {copy.tags[item]}
              </Link>
            );
          })}
        </div>
      </section>

      <section aria-label={copy.breadcrumb} className="py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="mb-6 text-xs font-semibold tracking-[0.06em] text-ink-faint uppercase">
            {copy.index.postsCount(slugs.length)}
          </p>
          <ul className="grid gap-5 md:grid-cols-2">
            {slugs.map((slug) => {
              const post = posts[slug];
              const meta = BLOG_META[slug];
              const postPath = publicRoutePath(locale, blogPostPageKind(slug));
              return (
                <li key={slug}>
                  <article className="group relative flex h-full flex-col rounded-xl border border-line bg-surface-1 p-6 transition-colors hover:border-line-strong has-[a.card-link:focus-visible]:ring-2 has-[a.card-link:focus-visible]:ring-spark-edge/60">
                    <header className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-faint">
                      <time dateTime={meta.published}>
                        {formatBlogDate(meta.published, locale)}
                      </time>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {copy.post.readingTime(readingMinutes(post))}
                      </span>
                    </header>
                    <h2 className="mt-3 font-display text-xl leading-snug font-semibold text-balance text-ink">
                      <Link
                        to={postPath}
                        className="card-link after:absolute after:inset-0 focus-visible:outline-none"
                      >
                        {post.title}
                      </Link>
                    </h2>
                    <p className="mt-2.5 flex-1 text-sm leading-relaxed text-pretty text-ink-muted">
                      {post.summary}
                    </p>
                    <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-1">
                      <ul className="flex flex-wrap gap-1.5">
                        {meta.tags.map((item) => (
                          <li key={item}>
                            <Link
                              to={publicRoutePath(locale, blogTagPageKind(item))}
                              className="relative z-1 inline-flex items-center rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                            >
                              {copy.tags[item]}
                            </Link>
                          </li>
                        ))}
                      </ul>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-spark-ink">
                        {copy.index.readPost}
                        <ArrowRight
                          className="size-3.5 transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </footer>
                  </article>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <PublicCta title={copy.cta.title} subtitle={copy.cta.subtitle}>
        <AuthLink
          signedIn={signedIn}
          label={copy.cta.button}
          className={appButtonClass("default", "lg")}
        />
        <Link to={publicRoutePath(locale, "templates")} className={appButtonClass("outline", "lg")}>
          {copy.cta.templates}
          <ArrowRight aria-hidden="true" />
        </Link>
      </PublicCta>
    </PublicLayout>
  );
}
