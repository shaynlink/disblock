/**
 * All blog posts in every language at once, for the build: page heads, Open Graph images,
 * RSS feeds and `llms.txt`. The site's own pages load one language at a time, with `loadBlogPosts`.
 */
import type { BlogPosts } from "./blogData.ts";
import { BLOG_POSTS_EN } from "./blogPosts.en.ts";
import { BLOG_POSTS_FR } from "./blogPosts.fr.ts";
import type { Locale } from "./publicRoutes.ts";

export const BLOG_POSTS: Record<Locale, BlogPosts> = {
  en: BLOG_POSTS_EN,
  fr: BLOG_POSTS_FR,
};
