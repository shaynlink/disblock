/** The tools' copy in every language, for the build: page heads, Open Graph images, `llms.txt`. */
import "../i18n/allCatalogs.ts";
import { translated } from "../i18n/catalog.ts";
import type { Locale } from "../i18n/locales.ts";
import { TOOLS_EN } from "./toolsCopy.en.ts";
import { TOOLS_FR } from "./toolsCopy.fr.ts";
import type { ToolsCopy } from "./toolsData.ts";

export function toolsCopyIn(locale: Locale): ToolsCopy {
  return translated({ en: TOOLS_EN, fr: TOOLS_FR }, "tools", locale);
}
