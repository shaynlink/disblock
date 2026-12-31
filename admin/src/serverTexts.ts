/** What the server writes in English, in the reader's language. */
import { loggedTriggerName } from "../../web/src/blocks/triggerNames.ts";
import { sayIn } from "../../web/src/lib/say.ts";
import type { AdminLocale } from "./types.ts";

/** A text the server saved in both languages; older rows only have the English. */
export function savedText(
  en: string | null,
  fr: string | null,
  locale: AdminLocale,
): string | null {
  return locale === "fr" ? (fr ?? en) : en;
}

export function loggedTrigger(label: string, locale: AdminLocale): string {
  return locale === "en" ? label : loggedTriggerName(label, locale, sayIn(locale));
}

/** What an admin did, as the audit log names it. */
const AUDIT_ACTIONS: Readonly<Record<string, readonly [en: string, fr: string]>> = {
  settings: ["Guard settings changed", "Limites modifiées"],
  capacity_settings: ["Capacity settings changed", "Réglages de capacité modifiés"],
  admit: ["Waiting list let in", "Liste d'attente admise"],
  admit_user: ["Account let in", "Compte admis"],
  ban_user: ["User banned", "Utilisateur banni"],
  unban_user: ["User unbanned", "Utilisateur débanni"],
  note_user: ["Note on a user changed", "Note sur un utilisateur modifiée"],
  credit_adjustment: ["Credits adjusted", "Crédits ajustés"],
  suspend: ["Bot suspended", "Bot suspendu"],
  resume: ["Bot resumed", "Bot réactivé"],
  set_bot_plan: ["Bot plan set", "Offre d'un bot fixée"],
  remove_bot_plan: ["Bot plan back to its subscription", "Offre d'un bot rendue à son abonnement"],
  campaign_create: ["Campaign created", "Campagne créée"],
  campaign_update: ["Campaign changed", "Campagne modifiée"],
  referral_review: ["Referral reviewed", "Parrainage examiné"],
};

export const AUDIT_ACTION_NAMES: readonly string[] = Object.keys(AUDIT_ACTIONS);

export function auditAction(action: string, locale: AdminLocale): string {
  const names = Object.hasOwn(AUDIT_ACTIONS, action) ? AUDIT_ACTIONS[action]! : [action, action];
  return locale === "fr" ? names[1]! : names[0]!;
}

/** The states, reasons and figures the server names, and their French. */
const WORDS: Readonly<Record<string, string>> = {
  // Bot and release states
  online: "en ligne",
  starting: "démarrage",
  stopped: "arrêté",
  error: "erreur",
  deployed: "déployée",
  unknown: "inconnu",
  none: "aucune",
  // Referral rewards
  pending: "en attente",
  rewarded: "récompensé",
  rejected: "refusé",
  // Why a bot is suspended
  rate_limit: "limite de débit",
  admin: "par un admin",
  // Why credits moved
  top_up: "recharge",
  executions: "exécutions",
  admin_adjustment: "ajustement admin",
  referral_reward: "récompense de parrainage",
  promo: "code promo",
  // Monitored services
  "Discord Platform & Gateway": "Discord : plateforme et passerelle",
  "Stripe Billing": "Facturation Stripe",
  "Accepted errors (7d)": "Erreurs acceptées (7 j)",
  "Active subscriptions": "Abonnements actifs",
  App: "Application",
  Balance: "Solde",
  "Bots online / enabled": "Bots en ligne / activés",
  Branches: "Branches",
  "CPU P99 (us)": "CPU P99 (µs)",
  "Capture API": "API de capture",
  "Capture SDK": "SDK de capture",
  "Computes active": "Calculs actifs",
  Configuration: "Configuration",
  Configured: "Configuré",
  "Disputes / Failed": "Litiges / échecs",
  "Edge HTTP (1h)": "HTTP en périphérie (1 h)",
  "Events (7d)": "Événements (7 j)",
  "Failing workflows": "Workflows en échec",
  "Gateway workers": "Workers de passerelle",
  Host: "Hôte",
  "Interactions verified": "Interactions vérifiées",
  "Last run": "Dernière exécution",
  "Latest release": "Dernière version",
  Live: "Production",
  "Logical size": "Taille logique",
  "Machines started": "Machines démarrées",
  Mode: "Mode",
  "Pageviews (7d)": "Pages vues (7 j)",
  PostgreSQL: "PostgreSQL",
  "Platform status": "État de la plateforme",
  "Query API": "API de requêtes",
  "Query only": "Requêtes seules",
  Release: "Version",
  Repository: "Dépôt",
  "Status endpoint unreachable": "Page d'état injoignable",
  "Subrequests (24h)": "Sous-requêtes (24 h)",
  Test: "Test",
  "Transactions (7d)": "Transactions (7 j)",
  "Unique actors (7d)": "Acteurs uniques (7 j)",
  "Unresolved issues": "Problèmes non résolus",
  "Worker errors (24h)": "Erreurs du Worker (24 h)",
  "Worker requests (24h)": "Requêtes du Worker (24 h)",
  "Workflows tracked": "Workflows suivis",
};

/** The French the server's word has, or null. */
export function wordFr(word: string): string | null {
  return Object.hasOwn(WORDS, word) ? WORDS[word]! : null;
}

export function serverWord(word: string, locale: AdminLocale): string {
  return locale === "fr" ? (wordFr(word) ?? word) : word;
}

/** Sentences the server writes around a name or a figure. */
const SENTENCES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^Missing (.+)$/, "$1 manquant"],
  [
    /^Configure (.+) to aggregate live metrics$/,
    "Configurez $1 pour agréger les mesures en direct",
  ],
  [
    /^Configure (.+) and (.+) to read HogQL insights$/,
    "Configurez $1 et $2 pour lire les analyses HogQL",
  ],
  [/^(€\S+) \((\S+) pending\)$/, "$1 ($2 en attente)"],
  [/^Campaign signup bonus \((.+)\)$/, "bonus d'inscription de la campagne $1"],
  [/^Promo code (.+)$/, "code $1"],
  [/^Referral bonus \(first payment of referred user\)$/, "premier paiement du filleul"],
];

export function serverSentence(text: string, locale: AdminLocale): string {
  if (locale === "en") {
    return text;
  }
  const sentence = SENTENCES.find(([pattern]) => pattern.test(text));
  return sentence ? text.replace(sentence[0], sentence[1]) : serverWord(text, locale);
}
