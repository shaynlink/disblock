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
import { Breadcrumbs, PublicHero, PublicLayout, SiteBlock } from "../../components/PublicSite.tsx";
import { ToolsCta } from "../../components/ToolLayout.tsx";
import { publicRoutePath, toolPageKind } from "../../data/publicRoutes.ts";
import type { Locale } from "../../i18n/locales.ts";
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
        tone="blue"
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
      <SiteBlock above="blue" label={copy.common.breadcrumb}>
        <ul className="grid gap-4 md:grid-cols-2">
          {TOOL_SLUGS.map((slug) => {
            const tool = copy.tools[slug];
            const Icon = TOOL_ICONS[slug];
            return (
              <li key={slug}>
                <Link
                  to={publicRoutePath(locale, toolPageKind(slug))}
                  className="group grid h-full grid-cols-[auto_minmax(0,1fr)] gap-x-5 rounded-2xl bg-surface-1 p-6 transition-colors hover:bg-surface-3 sm:p-7"
                >
                  <Icon className="mt-0.5 size-7 text-ink" aria-hidden="true" />
                  <div className="flex flex-col">
                    <h2 className="font-display text-2xl leading-tight font-bold tracking-[-0.025em] text-ink">
                      {tool.name}
                    </h2>
                    <p className="mt-2 flex-1 text-base leading-relaxed text-ink-muted">
                      {tool.summary}
                    </p>
                    <span className="mt-5 inline-flex items-center gap-2 text-[15px] font-semibold text-ink underline decoration-2 underline-offset-4 group-hover:decoration-4">
                      {copy.index.open(tool.name)}
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </SiteBlock>
      <ToolsCta locale={locale} copy={copy} signedIn={signedIn} />
    </PublicLayout>
  );
}
