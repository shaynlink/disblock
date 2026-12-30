import type { BlogPost } from "./blogData.ts";
import type { Locale } from "../i18n/locales.ts";
import { sayIn } from "../lib/say.ts";
import releaseTranslations from "./releaseTranslations.json" with { type: "json" };

export type ReleaseSlug = `release-${string}`;
export interface ReleaseMeta {
  version: string;
  slug: ReleaseSlug;
  publishedAt: string;
}

export interface ReleaseNotes {
  title: string;
  summary: string;
  changes: string[];
}

// Only the metadata ships with navigation. Blog pages load the notes.
export const releases: ReleaseMeta[] = __RELEASES__;
export const latestRelease = releases[0];

/**
 * The article of each release. Translated versions live in `releaseTranslations.json`;
 * releases without one fall back to English under headings in the reader's language.
 */
export function releasePosts(locale: Locale, notes: ReleaseNotes[]): Record<ReleaseSlug, BlogPost> {
  const say = sayIn(locale);
  const posts: Record<ReleaseSlug, BlogPost> = {};
  for (const [index, { slug, version }] of releases.entries()) {
    const translated =
      locale === "en" || locale === "fr"
        ? undefined
        : (releaseTranslations as Record<string, Partial<Record<Locale, ReleaseNotes>>>)[version]?.[
            locale
          ];
    const { title, summary, changes } = translated ?? notes[index]!;
    posts[slug] = {
      title: `Disblock v${version}\u00a0· ${title}`,
      summary,
      seoTitle: say(
        "Disblock v{version} · Release notes",
        "Disblock v{version} · Notes de version",
        { version },
      ),
      seoDescription: summary,
      sections: [
        {
          id: "changes",
          heading: say("What changed", "Ce qui change"),
          blocks: [{ type: "list", items: changes }],
        },
      ],
    };
  }
  return posts;
}
