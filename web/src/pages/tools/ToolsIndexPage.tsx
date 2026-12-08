import { use, useEffect } from "react";
import {
  ArrowRight,
  Clock,
  KeyRound,
  LayoutGrid,
  type LucideIcon,
  Palette,
  PanelsTopLeft,
  Snowflake,
  Terminal,
  Type,
} from "lucide-react";
import { Link } from "react-router";
import { Breadcrumbs, PublicHero, PublicLayout } from "../../components/PublicSite.tsx";
import { ToolsCta } from "../../components/ToolLayout.tsx";
import { type Locale, publicRoutePath, toolPageKind } from "../../data/publicRoutes.ts";
import { loadToolsCopy } from "../../data/toolsData.ts";
import { TOOL_SLUGS, type ToolSlug } from "../../data/toolsMeta.ts";
import { syncDocumentSeo } from "../../lib/seo.ts";

const TOOL_ICONS: Record<ToolSlug, LucideIcon> = {
  "discord-embed-builder": PanelsTopLeft,
  "discord-permissions-calculator": KeyRound,
  "discord-timestamp-generator": Clock,
  "discord-text-formatting": Type,
  "discord-components-builder": LayoutGrid,
  "discord-snowflake-decoder": Snowflake,
  "discord-color-picker": Palette,
  "discord-slash-command-builder": Terminal,
};

/** `/tools`: every free Discord tool, as cards. */
export function ToolsIndexPage({
  locale,
  signedIn = false,
}: {
  locale: Locale;
  signedIn?: boolean;
}) {
  const copy = use(loadToolsCopy(locale));

  useEffect(() => {
    syncDocumentSeo(locale, "tools", copy.index.seo);
  }, [locale, copy]);

  return (
    <PublicLayout locale={locale} page="tools" signedIn={signedIn} section="tools">
      <PublicHero
        eyebrow={copy.index.hero.eyebrow}
        title={copy.index.hero.title}
        subtitle={copy.index.hero.subtitle}
        before={
          <Breadcrumbs
            locale={locale}
            items={[
              { label: "Disblock", to: publicRoutePath(locale, "landing") },
              { label: copy.common.breadcrumb },
            ]}
          />
        }
      />
      <section aria-label={copy.common.breadcrumb} className="py-14 sm:py-16">
        <ul className="mx-auto grid max-w-6xl gap-5 px-4 sm:px-6 md:grid-cols-2">
          {TOOL_SLUGS.map((slug) => {
            const tool = copy.tools[slug];
            const Icon = TOOL_ICONS[slug];
            return (
              <li key={slug}>
                <Link
                  to={publicRoutePath(locale, toolPageKind(slug))}
                  className="group flex h-full flex-col rounded-xl border border-line bg-surface-1 p-6 transition-colors hover:border-line-strong"
                >
                  <span className="flex size-10 items-center justify-center rounded-lg bg-spark-soft text-spark-ink">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <h2 className="mt-5 font-display text-xl font-semibold text-ink">{tool.name}</h2>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">
                    {tool.summary}
                  </p>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-spark-ink">
                    {copy.index.open(tool.name)}
                    <ArrowRight
                      className="size-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <ToolsCta locale={locale} copy={copy} signedIn={signedIn} />
    </PublicLayout>
  );
}
