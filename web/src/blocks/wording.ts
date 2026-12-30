/** The language the editor's blocks, problems and simulator speak, and the words they share. */
import type { Locale } from "../i18n/locales.ts";
import type { MessageValues } from "../i18n/format.ts";
import { sayIn } from "../lib/say.ts";
import { wordTable } from "../i18n/catalog.ts";

let current: Locale = "en";

/** The language blocks are currently defined in. */
export function blockLocale(): Locale {
  return current;
}

/** Called by `registerBlocks`, which defines the blocks in that language. */
export function setBlockLocale(locale: Locale): void {
  current = locale;
}

/** A text in the blocks' language. English and French are written side by side, so none is forgotten. */
export function say(en: string, fr: string, values?: MessageValues): string {
  return sayIn(current)(en, fr, values);
}

const SCOPES_FR: Readonly<Record<string, string>> = {
  local: "de l'exécution",
  bot: "du bot",
  guild: "du serveur",
  server: "du serveur",
  channel: "du salon",
  member: "du membre",
  user: "de l'utilisateur",
  message: "du message",
};

/** Who a variable belongs to, after a French noun: « la variable du membre ». */
const scopes = wordTable(
  "scopes",
  "Who a saved variable belongs to, as a complement of the word for variable.",
  SCOPES_FR,
);

export function scopeWord(scope: string, locale: Locale = current): string {
  return scopes(scope, locale);
}

const UNITS_FR: Readonly<Record<string, string>> = {
  second: "seconde",
  seconds: "secondes",
  minute: "minute",
  minutes: "minutes",
  hour: "heure",
  hours: "heures",
  day: "jour",
  days: "jours",
};

/** A unit of time in French. */
const units = wordTable("units", "A unit of time, after a number.", UNITS_FR);

export function unitWord(unit: string, locale: Locale = current): string {
  return units(unit, locale);
}

const ACTIONS_FR: Readonly<Record<string, string>> = {
  kick: "expulser le membre",
  ban: "bannir le membre",
  update: "modifier",
  delete: "supprimer",
  "create stage instance": "démarrer la conférence",
  "update stage instance": "modifier la conférence",
  "add thread member": "ajouter un membre au fil",
  "bulk delete messages": "supprimer des messages",
  "clear reactions": "effacer les réactions",
  "create automod rule": "créer une règle AutoMod",
  "create thread": "créer un fil",
  "create thread from message": "ouvrir un fil sur le message",
  "delete channel": "supprimer un salon",
  "delete invite": "supprimer une invitation",
  "delete message": "supprimer le message déclencheur",
  "delete message by id": "supprimer un message",
  "delete role": "supprimer un rôle",
  "delete scheduled event": "supprimer un événement",
  "discord read": "lire une information de Discord",
  "end poll": "terminer un sondage",
  "join thread": "rejoindre un fil",
  "moderate voice": "modération vocale",
  "pin message": "épingler un message",
  "publish message": "publier une annonce",
  react: "réagir",
  "remove thread member": "retirer un membre du fil",
  "remove timeout": "lever l'exclusion temporaire",
  "set nickname": "changer le pseudo",
  timeout: "exclure temporairement le membre",
  "transfer message": "transférer un message",
  unban: "débannir l'utilisateur",
  "unpin message": "désépingler un message",
  "update thread": "modifier un fil",
};

/** What an action does in French, given its type. */
const actions = wordTable("actions", "What an action does, quoted in a sentence.", ACTIONS_FR);

export function actionWord(action: string, locale: Locale = current): string {
  return actions(action, locale);
}

const MESSAGE_KINDS_FR: Readonly<Record<string, string>> = {
  reply: "réponse",
  "interaction follow-up": "réponse de plus",
  message: "message",
  "temporary message": "message temporaire",
  "updated message": "message modifié",
  "direct message": "message privé",
  modal: "formulaire",
  "forum post": "post de forum",
};

/** What sort of message a preview shows, in French. A webhook keeps its own name. */
const messageKinds = wordTable(
  "messageKinds",
  "What sort of message a preview shows.",
  MESSAGE_KINDS_FR,
);

export function messageKindWord(kind: string, locale: Locale = current): string {
  return messageKinds(kind, locale);
}

const CHANNEL_KINDS_FR: Readonly<Record<string, string>> = {
  text: "textuel",
  voice: "vocal",
  announcement: "d'annonces",
  forum: "de forum",
  stage: "de conférence",
  category: "catégorie",
};

/** A kind of channel, after « salon ». */
const channelKinds = wordTable(
  "channelKinds",
  "A kind of channel, after the word for channel.",
  CHANNEL_KINDS_FR,
);

export function channelKindWord(kind: string, locale: Locale = current): string {
  return channelKinds(kind, locale);
}

const TARGET_KINDS_FR: Readonly<Record<string, string>> = {
  member: "le membre",
  role: "le rôle",
};

/** Who a channel permission is for. */
const targetKinds = wordTable("targetKinds", "Who a channel permission is for.", TARGET_KINDS_FR);

export function targetKindWord(kind: string, locale: Locale = current): string {
  return targetKinds(kind, locale);
}

const PRESETS_FR: Readonly<Record<string, string>> = {
  allow_view_send: "autoriser à voir et écrire",
  deny_view: "interdire de voir",
  deny_send: "interdire d'écrire",
  allow_voice: "autoriser le vocal",
  deny_voice: "interdire le vocal",
  reset: "revenir aux permissions normales",
};

/** A channel permission preset. */
const presets = wordTable("presets", "A channel permission preset.", PRESETS_FR);

export function presetWord(preset: string, locale: Locale = current): string {
  return presets(preset, locale);
}

const OPTION_KINDS_FR: Readonly<Record<string, string>> = {
  string: "texte",
  integer: "nombre entier",
  number: "nombre décimal",
  boolean: "oui / non",
  user: "membre",
  channel: "salon",
  role: "rôle",
  mentionable: "membre ou rôle",
  attachment: "fichier",
};

/** A command option's kind. */
const optionKinds = wordTable(
  "optionKinds",
  "The kind of value a command option takes.",
  OPTION_KINDS_FR,
);

export function optionKindWord(kind: string, locale: Locale = current): string {
  return optionKinds(kind, locale);
}
