import { type ReactNode, use, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  Compass,
  Hash,
  LayoutTemplate,
  Wrench,
} from "lucide-react";
import { Link } from "react-router";
import { templateInfo, templateSlug } from "../blocks/templateCatalog.ts";
import { DocBlockView } from "../components/DocContent.tsx";
import { DocsPager } from "../components/DocsLayout.tsx";
import { AuthLink, Breadcrumbs, PublicCta, PublicLayout } from "../components/PublicSite.tsx";
import { Tag } from "../components/Tag.tsx";
import { BLOG_COPY, formatBlogDate, loadBlogPosts } from "../data/blogData.ts";
import { BLOG_META, BLOG_RELATED, BLOG_SLUGS_BY_DATE, type BlogSlug } from "../data/blogMeta.ts";
import { readingMinutes } from "../data/docsData.ts";
import {
  type Locale,
  blogPostPageKind,
  blogTagPageKind,
  docPageKind,
  publicRoutePath,
  templatePageKind,
  toolPageKind,
} from "../data/publicRoutes.ts";
import { syncDocumentSeo } from "../lib/seo.ts";
import { appButtonClass } from "../lib/styles.ts";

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
    <section className="rounded-xl border border-line bg-surface-1 p-5">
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
  const copy = BLOG_COPY[locale];
  const post = posts[slug];
  const meta = BLOG_META[slug];
  const related = BLOG_RELATED[slug];
  const page = blogPostPageKind(slug);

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
      <div className="mx-auto max-w-[46rem] px-4 pt-10 pb-16 sm:px-6 sm:pt-14 sm:pb-20">
        <article>
          <Breadcrumbs
            locale={locale}
            items={[
              { label: "Disblock", to: publicRoutePath(locale, "landing") },
              { label: copy.breadcrumb, to: publicRoutePath(locale, "blog") },
              { label: post.title },
            ]}
          />

          <header className="mt-8 border-b border-line pb-8">
            <ul className="flex flex-wrap gap-2" aria-label={copy.post.tagsLabel}>
              {meta.tags.map((item) => (
                <li key={item}>
                  <Link
                    to={publicRoutePath(locale, blogTagPageKind(item))}
                    className="inline-flex items-center rounded-full border border-line bg-surface-1 px-2.5 py-0.5 text-xs font-medium text-spark-ink transition-colors hover:border-spark-edge"
                  >
                    {copy.tags[item]}
                  </Link>
                </li>
              ))}
            </ul>

            <h1
              id="main-heading"
              tabIndex={-1}
              className="mt-5 font-display text-[32px] leading-[1.1] font-bold tracking-[-0.03em] text-balance text-ink sm:text-[42px]"
            >
              {post.title}
            </h1>

            <p className="mt-4 text-[17px] leading-relaxed text-pretty text-ink-muted">
              {post.summary}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-faint">
              <span className="font-medium text-ink-muted">{copy.post.byline(copy.author)}</span>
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
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3.5" aria-hidden="true" />
                {copy.post.readingTime(readingMinutes(post))}
              </span>
            </div>
          </header>

          {post.sections.map((item) => (
            <section key={item.id} aria-labelledby={item.id} className="pt-10">
              <h2
                id={item.id}
                className="group flex scroll-mt-24 items-center gap-2 font-display text-[22px] leading-7 font-semibold tracking-[-0.015em] text-balance text-ink"
              >
                {item.heading}
                <a
                  href={`#${item.id}`}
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

          <section aria-labelledby="related-heading" className="mt-14 border-t border-line pt-10">
            <h2
              id="related-heading"
              className="font-display text-xl font-semibold tracking-[-0.015em] text-ink"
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
                    const tpl = templateInfo(id);
                    return (
                      <li key={id} className="flex items-center justify-between gap-2">
                        <Link
                          to={publicRoutePath(locale, templatePageKind(templateSlug(id)))}
                          className="text-ink-muted transition-colors hover:text-ink"
                        >
                          {tpl.name}
                        </Link>
                        <Tag tone={tpl.plan === "free" ? "outline" : "accent"}>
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
        </article>
      </div>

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
