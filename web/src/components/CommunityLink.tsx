import type { ReactNode } from "react";
import { SITE_COPY } from "../data/siteCopy.ts";
import { SUPPORT_DISCORD_URL } from "../data/supportLinks.ts";
import { translated } from "../i18n/catalog.ts";
import type { Locale } from "../i18n/locales.ts";
import { trackEvent } from "../lib/analytics.ts";
import { siteButtonClass } from "../lib/styles.ts";
import { DiscordIcon } from "./DiscordIcon.tsx";

/**
 * A link to the official Discord server, opened beside the page. It shows nothing until the
 * build is given the server's invite. Its icon comes sized, for use outside of a button.
 */
export function CommunityLink({
  locale,
  source,
  label = "name",
  className,
  children,
}: {
  locale: Locale;
  /** Where the link is, for the analytics. */
  source: string;
  /** The server's name, a call to join it, or the icon alone with the name for its label. */
  label?: "name" | "join" | "icon";
  className?: string;
  /** Replaces the icon and the label. */
  children?: ReactNode;
}) {
  if (!SUPPORT_DISCORD_URL) {
    return null;
  }
  const { nav, community } = translated(SITE_COPY, "site", locale).help;
  const iconOnly = label === "icon";
  return (
    <a
      href={SUPPORT_DISCORD_URL}
      target="_blank"
      rel="noopener"
      aria-label={iconOnly ? nav.community : undefined}
      title={iconOnly ? nav.community : undefined}
      onClick={() => trackEvent("community_opened", { source, locale })}
      className={className}
    >
      {children ?? (
        <>
          <DiscordIcon className="size-4 shrink-0" />
          {!iconOnly && <span>{label === "join" ? community.join : nav.community}</span>}
        </>
      )}
    </a>
  );
}

/** An invitation to the official Discord server, at the end of an article. */
export function CommunityCard({ locale, source }: { locale: Locale; source: string }) {
  if (!SUPPORT_DISCORD_URL) {
    return null;
  }
  const { community } = translated(SITE_COPY, "site", locale).help;
  return (
    <aside className="mt-10 flex flex-col gap-5 rounded-2xl bg-surface-1 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-display text-xl leading-7 font-bold tracking-[-0.02em] text-ink">
          {community.title}
        </p>
        <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">{community.text}</p>
      </div>
      <CommunityLink
        locale={locale}
        source={source}
        label="join"
        className={siteButtonClass("ink", "sm", "self-start sm:self-center")}
      />
    </aside>
  );
}
