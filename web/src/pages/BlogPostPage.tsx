import { type ReactNode, use, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Compass,
  Hash,
  LayoutTemplate,
  Rss,
  Wrench,
} from "lucide-react";
import { Link } from "react-router";
import { templateInfo, templateSlug } from "../blocks/templateCatalog.ts";
import { CommunityCard } from "../components/CommunityLink.tsx";
import { DocBlockView } from "../components/DocContent.tsx";
import { DocsPager } from "../components/DocsLayout.tsx";
import {
  AuthLink,
  Breadcrumbs,
  PublicCta,
  PublicHero,
  PublicLayout,
  SiteBlock,
} from "../components/PublicSite.tsx";
import { Tag } from "../components/Tag.tsx";
import { BLOG_COPY, formatBlogDate, loadBlogPosts } from "../data/blogData.ts";
import { BLOG_META, BLOG_RELATED, BLOG_SLUGS_BY_DATE, type BlogSlug } from "../data/blogMeta.ts";
import { sayIn } from "../lib/say.ts";
import {
  changelogFeedLabel,
  changelogFeedLocale,
  changelogFeedPath,
} from "../data/changelogFeed.ts";
import { latestRelease, releases } from "../data/releasePosts.ts";
import { readingMinutes } from "../data/docsData.ts";
import {
  blogPostPageKind,
  blogTagPageKind,
  docPageKind,
  publicRoutePath,
  templatePageKind,
  toolPageKind,
} from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { siteButtonClass } from "../lib/styles.ts";
import { translated } from "../i18n/catalog.ts";

export interface BlogPostPageProps {
  locale: Locale;
  slug: BlogSlug;
  signedIn?: boolean;
}

function RelatedCard({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl bg-surface-1 p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
        {icon}
        {title}
      </h3>
      <ul className="mt-3.5 space-y-2.5 text-sm">{children}</ul>
    </section>
  );
}

/** `/blog/<slug>`: one article, its metadata, blocks and related templates/tools/docs. */
export function BlogPostPage({ locale, slug, signedIn = false }: BlogPostPageProps) {
  const posts = use(loadBlogPosts(locale));
  const copy = translated(BLOG_COPY, "blogPage", locale);
  const post = posts[slug];
  const meta = BLOG_META[slug];
  const related = BLOG_RELATED[slug];
  const page = blogPostPageKind(slug);

  const release = releases.find((entry) => entry.slug === slug);

  useEffect(() => {
    if (slug !== latestRelease?.slug) return;
    try {
      localStorage.setItem(`disblock:read:${slug}`, "1");
      window.dispatchEvent(new Event("disblock:release-read"));
    } catch {
      // Storage may be disabled. The release remains accessible.
    }
  }, [slug]);

  const position = BLOG_SLUGS_BY_DATE.indexOf(slug);
  const previous = position > 0 ? BLOG_SLUGS_BY_DATE[position - 1] : undefined;
  const next = BLOG_SLUGS_BY_DATE[position + 1];

  useEffect(() => {
    syncDocumentSeo(locale, page, {
      title: post.seoTitle,
      description: post.seoDescription,
    });
  }, [locale, page, post]);

  return (
    <PublicLayout locale={locale} page={page} signedIn={signedIn} section="blog">
      <article className="contents">
        <PublicHero
          tone="pink"
          title={post.title}
          subtitle={post.summary}
          before={
            <Breadcrumbs
              locale={locale}
              items={[
                { label: "Disblock", to: publicRoutePath(locale, "landing") },
                { label: copy.breadcrumb, to: publicRoutePath(locale, "blog") },
                { label: post.title },
              ]}
            />
          }
        >
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px] text-ink-muted">
            <span className="font-semibold text-ink">{copy.post.byline(copy.author)}</span>
            <span>
              {copy.post.publishedOn}{" "}
              <time dateTime={meta.published}>{formatBlogDate(meta.published, locale)}</time>
            </span>
            {meta.updated > meta.published && (
              <span>
                {copy.post.updatedOn}{" "}
                <time dateTime={meta.updated}>{formatBlogDate(meta.updated, locale)}</time>
              </span>
            )}
            <span>{copy.post.readingTime(readingMinutes(post))}</span>
          </div>
          <ul className="mt-5 flex flex-wrap gap-2" aria-label={copy.post.tagsLabel}>
            {meta.tags.map((item) => (
              <li key={item}>
                <Link
                  to={publicRoutePath(locale, blogTagPageKind(item))}
                  className="inline-flex min-h-8 items-center rounded-lg bg-surface-2 px-3 text-sm font-medium text-ink transition-colors hover:bg-surface-3"
                >
                  {copy.tags[item]}
                </Link>
              </li>
            ))}
            {release && (
              <li>
                <a
                  href={changelogFeedPath(locale)}
                  hrefLang={changelogFeedLocale(locale)}
                  className="inline-flex min-h-8 items-center gap-2 rounded-lg bg-surface-2 px-3 text-sm font-medium text-ink transition-colors hover:bg-surface-3"
                >
                  <Rss className="size-4" aria-hidden="true" />
                  {changelogFeedLabel(locale, copy.changelogRss.label)}
                </a>
              </li>
            )}
          </ul>
        </PublicHero>

        <SiteBlock above="pink" label={post.title} className="max-w-[51rem] pt-8! sm:pt-12!">
          {post.sections.map((item) => (
            <section key={item.id} aria-labelledby={item.id} className="pt-10">
              <h2
                id={item.id}
                className="group flex scroll-mt-24 items-center gap-2 font-display text-[26px] leading-[1.12] font-bold tracking-[-0.025em] text-balance text-ink sm:text-[30px]"
              >
                {item.heading}
                <a
                  href={`#${item.id}`}
                  data-markdown="skip"
                  aria-label={item.heading}
                  className="text-ink-faint opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Hash className="size-4" aria-hidden="true" />
                </a>
              </h2>
              <div className="mt-4 space-y-5">
                {item.blocks.map((block, index) => (
                  <DocBlockView key={`${item.id}-${index}`} block={block} locale={locale} />
                ))}
              </div>
            </section>
          ))}

          {release ? (
            <a
              className="mt-10 inline-flex items-center gap-2 text-sm font-semibold text-spark-ink hover:underline"
              href={`https://github.com/shaynlink/disblock/releases/tag/v${release.version}`}
            >
              {sayIn(locale)("View on GitHub", "Voir sur GitHub")}
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          ) : (
            <section aria-labelledby="related-heading" className="mt-14 border-t border-line pt-10">
              <h2
                id="related-heading"
                className="font-display text-[26px] leading-[1.12] font-bold tracking-[-0.025em] text-ink"
              >
                {copy.post.relatedHeading}
              </h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {related.templates.length > 0 && (
                  <RelatedCard
                    title={copy.post.relatedTemplates}
                    icon={<LayoutTemplate className="size-4 text-spark-ink" aria-hidden="true" />}
                  >
                    {related.templates.map((id) => {
                      const tpl = templateInfo(id, locale);
                      return (
                        <li key={id} className="flex items-center justify-between gap-2">
                          <Link
                            to={publicRoutePath(locale, templatePageKind(templateSlug(id)))}
                            className="text-ink-muted transition-colors hover:text-ink"
                          >
                            {tpl.name}
                          </Link>
                          <Tag tone={tpl.plan === "free" ? "accent" : "outline"}>
                            {tpl.plan === "free" ? copy.post.freeTag : copy.post.proTag}
                          </Tag>
                        </li>
                      );
                    })}
                  </RelatedCard>
                )}

                {related.tools.length > 0 && (
                  <RelatedCard
                    title={copy.post.relatedTools}
                    icon={<Wrench className="size-4 text-spark-ink" aria-hidden="true" />}
                  >
                    {related.tools.map((toolSlug) => (
                      <li key={toolSlug}>
                        <Link
                          to={publicRoutePath(locale, toolPageKind(toolSlug))}
                          className="text-ink-muted transition-colors hover:text-ink"
                        >
                          {copy.toolTitles[toolSlug]}
                        </Link>
                      </li>
                    ))}
                  </RelatedCard>
                )}

                {related.docs.length > 0 && (
                  <RelatedCard
                    title={copy.post.relatedDocs}
                    icon={<BookOpen className="size-4 text-spark-ink" aria-hidden="true" />}
                  >
                    {related.docs.map((docSlug) => (
                      <li key={docSlug}>
                        <Link
                          to={publicRoutePath(locale, docPageKind(docSlug))}
                          className="text-ink-muted transition-colors hover:text-ink"
                        >
                          {copy.docTitles[docSlug]}
                        </Link>
                      </li>
                    ))}
                  </RelatedCard>
                )}

                {related.pages && related.pages.length > 0 && (
                  <RelatedCard
                    title={copy.post.relatedPages}
                    icon={<Compass className="size-4 text-spark-ink" aria-hidden="true" />}
                  >
                    {related.pages.map((relatedPage) => (
                      <li key={relatedPage}>
                        <Link
                          to={publicRoutePath(locale, relatedPage)}
                          className="text-ink-muted transition-colors hover:text-ink"
                        >
                          {copy.pageTitles[relatedPage]}
                        </Link>
                      </li>
                    ))}
                  </RelatedCard>
                )}
              </div>
            </section>
          )}

          <CommunityCard locale={locale} source="blog_post" />

          <DocsPager
            label={copy.post.pagerLabel}
            previous={
              previous && {
                to: publicRoutePath(locale, blogPostPageKind(previous)),
                caption: copy.post.previous,
                title: posts[previous].title,
              }
            }
            next={
              next && {
                to: publicRoutePath(locale, blogPostPageKind(next)),
                caption: copy.post.next,
                title: posts[next].title,
              }
            }
          />

          <p className="mt-8">
            <Link
              to={publicRoutePath(locale, "blog")}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-spark-ink hover:underline"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              {copy.post.allPosts}
            </Link>
          </p>
        </SiteBlock>
      </article>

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
