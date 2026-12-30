import type { SourceCopy } from "../i18n/catalog.ts";

/** The page of an address that names nothing. */
export interface NotFoundCopy {
  seoTitle: string;
  title: string;
  text: string;
  home: string;
  linksHeading: string;
}

export const NOT_FOUND_COPY: SourceCopy<NotFoundCopy> = {
  en: {
    seoTitle: "Page not found — Disblock",
    title: "This page does not exist",
    text: "The address may be mistyped, or the page may have moved. These are good places to start again.",
    home: "Back to the home page",
    linksHeading: "Where to go next",
  },
  fr: {
    seoTitle: "Page introuvable — Disblock",
    title: "Cette page n'existe pas",
    text: "L'adresse contient peut-être une erreur, ou la page a été déplacée. Voici de bons points de départ.",
    home: "Retour à l'accueil",
    linksHeading: "Où aller ensuite",
  },
};
