import { isDocSlug } from "../data/docsMeta.ts";
import { docPageKind, isPublicPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";

/**
 * Where an inline link goes: an https URL, an anchor on this page, or a public page or
 * article of the same locale, optionally with an anchor. Throws on anything else, so a
 * mistyped target fails the docs tests instead of shipping a dead link.
 */
export function resolveDocHref(
  locale: Locale,
  target: string,
): { kind: "external" | "anchor" | "route"; href: string } {
  if (target.startsWith("https://")) {
    return { kind: "external", href: target };
  }
  if (target.startsWith("#")) {
    return { kind: "anchor", href: target };
  }
  const [base = "", anchor] = target.split("#");
  const hash = anchor ? `#${anchor}` : "";
  if (isDocSlug(base)) {
    return { kind: "route", href: `${publicRoutePath(locale, docPageKind(base))}${hash}` };
  }
  if (isPublicPageKind(base)) {
    return { kind: "route", href: `${publicRoutePath(locale, base)}${hash}` };
  }
  throw new Error(`Unknown documentation link target "${target}"`);
}
