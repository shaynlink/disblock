/** The blog posts of every language, for the build: page heads, feeds, Open Graph images. */
import "../i18n/allCatalogs.ts";
import { translated } from "../i18n/catalog.ts";
import type { BlogPosts } from "./blogData.ts";
import { BLOG_POSTS_EN } from "./blogPosts.en.ts";
import { BLOG_POSTS_FR } from "./blogPosts.fr.ts";
import { RELEASE_NOTES_EN } from "./releaseNotes.en.ts";
import { RELEASE_NOTES_FR } from "./releaseNotes.fr.ts";
import { releasePosts } from "./releasePosts.ts";
import type { Locale } from "../i18n/locales.ts";

export function blogPostsIn(locale: Locale): BlogPosts {
  return {
    ...releasePosts(locale, locale === "fr" ? RELEASE_NOTES_FR : RELEASE_NOTES_EN),
    ...translated({ en: BLOG_POSTS_EN, fr: BLOG_POSTS_FR }, "blog", locale),
  };
}
