/**
 * The tools' copy in every language at once, for the build: page heads, Open Graph images,
 * `llms.txt`. The site's own pages load one language at a time, with `loadToolsCopy`.
 */
import type { Locale } from "./publicRoutes.ts";
import { TOOLS_EN } from "./toolsCopy.en.ts";
import { TOOLS_FR } from "./toolsCopy.fr.ts";
import type { ToolsCopy } from "./toolsData.ts";

export const TOOLS_COPY: Record<Locale, ToolsCopy> = { en: TOOLS_EN, fr: TOOLS_FR };
