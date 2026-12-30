import { describe, expect, it } from "vite-plus/test";
import {
  AUDIT_ACTION_NAMES,
  loggedTrigger,
  savedText,
  serverSentence,
  wordFr,
} from "./serverTexts.ts";

const PROVIDERS = import.meta.glob<string>("../../crates/server/src/providers/*.rs", {
  query: "?raw",
  import: "default",
  eager: true,
});

const SERVER = import.meta.glob<string>(
  ["../../crates/server/src/guards.rs", "../../crates/server/src/admin/*.rs"],
  { query: "?raw", import: "default", eager: true },
);

/** The actions the server writes in its audit log. */
const ACTIONS = Object.values(SERVER).flatMap((source) =>
  [...source.matchAll(/\baudit\(\s*&mut [^,]+,\s*[^,]+,\s*"(\w+)"/g)].map(([, action]) => action!),
);

/** The names of the figures the monitored services report. */
const FIGURES = Object.values(PROVIDERS).flatMap((source) =>
  [...source.matchAll(/\bmetric\(\s*"([^"]+)"/g)].map(([, label]) => label!),
);

describe("the server's texts", () => {
  it("has the French of every monitored figure", () => {
    expect(FIGURES.length).toBeGreaterThan(20);
    expect(FIGURES.filter((label) => wordFr(label) === null)).toEqual([]);
  });

  it("names every audited action", () => {
    expect([...new Set(ACTIONS)].sort()).toEqual([...AUDIT_ACTION_NAMES].sort());
  });

  it("translates around names and figures", () => {
    expect(serverSentence("Missing STRIPE_SECRET_KEY", "fr")).toBe("STRIPE_SECRET_KEY manquant");
    expect(serverSentence("€12.00 (+€3.50 pending)", "fr")).toBe("€12.00 (+€3.50 en attente)");
    expect(serverSentence("Promo code LAUNCH", "fr")).toBe("code LAUNCH");
    expect(serverSentence("HTTP 500", "fr")).toBe("HTTP 500");
    expect(serverSentence("Promo code LAUNCH", "en")).toBe("Promo code LAUNCH");
  });

  it("prefers the saved French, and falls back on the English", () => {
    expect(savedText("not found", "introuvable", "fr")).toBe("introuvable");
    expect(savedText("not found", null, "fr")).toBe("not found");
    expect(savedText("not found", "introuvable", "en")).toBe("not found");
    expect(loggedTrigger("member join", "fr")).toBe("arrivée d'un membre");
  });
});
