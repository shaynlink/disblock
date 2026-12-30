import type { BlogPost } from "./blogData.ts";
import type { Locale } from "./publicRoutes.ts";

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

// Only the metadata ships with navigation. Each blog chunk gets its own translation.
export const releases: ReleaseMeta[] = __RELEASES__;
export const latestRelease = releases[0];

export function releasePosts(locale: Locale, notes: ReleaseNotes[]): Record<ReleaseSlug, BlogPost> {
  const posts: Record<ReleaseSlug, BlogPost> = {};
  for (const [index, { slug, version }] of releases.entries()) {
    const { title, summary, changes } = notes[index]!;
    posts[slug] = {
      title: `Disblock v${version}\u00a0· ${title}`,
      summary,
      seoTitle:
        locale === "fr"
          ? `Disblock v${version} · Notes de version`
          : `Disblock v${version} · Release notes`,
      seoDescription: summary,
      sections: [
        {
          id: "changes",
          heading: locale === "fr" ? "Ce qui change" : "What changed",
          blocks: [{ type: "list", items: changes }],
        },
      ],
    };
  }
  return posts;
}
