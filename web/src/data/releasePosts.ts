import type { BlogPost } from "./blogData.ts";
import type { Locale } from "../i18n/locales.ts";
import { sayIn } from "../lib/say.ts";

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
 * The article of each release. Releases are written in English and French: `notes` are the
 * English ones in the other languages, under headings in the reader's.
 */
export function releasePosts(locale: Locale, notes: ReleaseNotes[]): Record<ReleaseSlug, BlogPost> {
  const say = sayIn(locale);
  const posts: Record<ReleaseSlug, BlogPost> = {};
  for (const [index, { slug, version }] of releases.entries()) {
    const { title, summary, changes } = notes[index]!;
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
