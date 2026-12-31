import type { Pair } from "../i18n/catalog.ts";

/**
 * Replaced at build time with the publisher's real legal identity. The
 * fallbacks deliberately make missing production information visible instead
 * of inventing an address or registration number.
 */
function required(value: string | undefined): Pair {
  const text = value?.trim();
  return text
    ? { en: text, fr: text }
    : { en: "To be completed before launch", fr: "À compléter avant mise en production" };
}

export const LEGAL_ENTITY = {
  publisher: required(import.meta.env.VITE_LEGAL_PUBLISHER),
  legalForm: required(import.meta.env.VITE_LEGAL_FORM),
  registeredAddress: required(import.meta.env.VITE_LEGAL_ADDRESS),
  registration: required(import.meta.env.VITE_LEGAL_REGISTRATION),
  vatNumber: required(import.meta.env.VITE_LEGAL_VAT),
  publicationDirector: required(import.meta.env.VITE_LEGAL_PUBLICATION_DIRECTOR),
} as const;

export const LEGAL_HOSTS: readonly Pair[] = [
  {
    en: "Cloudflare, Inc. — web delivery and image storage",
    fr: "Cloudflare, Inc. — diffusion du site et stockage des images",
  },
  { en: "Fly.io, Inc. — API and bot runtime", fr: "Fly.io, Inc. — API et exécution des bots" },
  { en: "Neon, Inc. — PostgreSQL database", fr: "Neon, Inc. — base de données PostgreSQL" },
];
