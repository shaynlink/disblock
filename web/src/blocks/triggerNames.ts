/**
 * What fires a trigger, as a short noun phrase in the reader's language: in problems, previews,
 * histories and logs. English keeps the phrasing of `triggerLabel`; these are for the others.
 */
import type { CalendarRepeat, Trigger, Weekday } from "../types.ts";
import type { Say } from "../lib/say.ts";
import { autocompleteCommand } from "./autocomplete.ts";
import { WEEKDAYS, clock } from "./calendar.ts";
import { unitWord } from "./wording.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";

/** A scheduled event's change: create, update, delete, user_add or user_remove. */
function eventState(kind: string, say: Say): string {
  return say(
    "scheduled event {kind, select, create {created} update {updated} delete {deleted} user_add {joined by a member} user_remove {left by a member} other {{kind}}}",
    "événement programmé {kind, select, create {créé} update {modifié} delete {supprimé} user_add {rejoint par un membre} user_remove {quitté par un membre} other {{kind}}}",
    { kind },
  );
}

/** A Stage instance's change: create, update or delete. */
function stageState(kind: string, say: Say): string {
  return say(
    "Stage {kind, select, create {started} update {updated} delete {ended} other {{kind}}}",
    "conférence {kind, select, create {démarrée} update {modifiée} delete {terminée} other {{kind}}}",
    { kind },
  );
}

/** The server's emojis or stickers changing. */
function expressionsState(kind: string, say: Say): string {
  return say(
    "{kind, select, emojis {server emojis updated} stickers {server stickers updated} other {{kind}}}",
    "{kind, select, emojis {emojis du serveur modifiés} stickers {autocollants du serveur modifiés} other {{kind}}}",
    { kind },
  );
}

/** A member who joins, leaves or switches voice channel, whichever it is without a channel. */
function voice(change: "join" | "leave" | "move", channel: string | undefined, say: Say): string {
  return channel
    ? say(
        "{change, select, join {member joined voice channel {channel}} leave {member left voice channel {channel}} other {member switched to voice channel {channel}}}",
        "{change, select, join {arrivée dans le salon vocal {channel}} leave {départ du salon vocal {channel}} other {passage au salon vocal {channel}}}",
        { change, channel },
      )
    : say(
        "{change, select, join {member joined voice} leave {member left voice} other {member switched voice channel}}",
        "{change, select, join {arrivée en vocal} leave {départ du vocal} other {changement de salon vocal}}",
        { change },
      );
}

/** A new article in a feed, named by its address or by its rank in the program. */
function rssItem(feed: string, say: Say): string {
  return say("RSS item · {feed}", "article RSS · {feed}", { feed });
}

/** The triggers that have nothing to name. */
const PLAIN = {
  on_error: (say: Say) => say("failed run", "exécution échouée"),
  member_join: (say: Say) => say("member joined", "arrivée d'un membre"),
  member_leave: (say: Say) => say("member left", "départ d'un membre"),
  member_update: (say: Say) => say("member updated", "membre modifié"),
  member_ban: (say: Say) => say("member banned", "membre banni"),
  member_unban: (say: Say) => say("user unbanned", "utilisateur débanni"),
  message_create: (say: Say) => say("message posted", "message posté"),
  message_edit: (say: Say) => say("message edited", "message modifié"),
  message_delete: (say: Say) => say("message deleted", "message supprimé"),
  thread_create: (say: Say) => say("thread created", "fil créé"),
  channel_create: (say: Say) => say("channel created", "salon créé"),
  channel_update: (say: Say) => say("channel updated", "salon modifié"),
  channel_delete: (say: Say) => say("channel deleted", "salon supprimé"),
  role_create: (say: Say) => say("role created", "rôle créé"),
  role_update: (say: Say) => say("role updated", "rôle modifié"),
  role_delete: (say: Say) => say("role deleted", "rôle supprimé"),
  invite_create: (say: Say) => say("invite created", "invitation créée"),
  invite_delete: (say: Say) => say("invite deleted", "invitation supprimée"),
  audit_log_entry_create: (say: Say) => say("audit log entry", "entrée du journal d'audit"),
  webhooks_update: (say: Say) => say("channel webhooks updated", "webhooks d'un salon modifiés"),
  poll_vote_add: (say: Say) => say("poll vote", "vote à un sondage"),
  poll_vote_remove: (say: Say) => say("poll vote removed", "vote retiré d'un sondage"),
  voice_state_update: (say: Say) => say("voice state changed", "état vocal modifié"),
} as const;

type PlainTrigger = keyof typeof PLAIN;

function isPlain(type: string): type is PlainTrigger {
  return Object.hasOwn(PLAIN, type);
}

/** The name of a trigger block or type that has no detail to show, or null. */
export function plainTriggerName(type: string, say: Say): string | null {
  return isPlain(type) ? PLAIN[type](say) : null;
}

function named(kind: string, name: string, say: Say): string {
  return say(
    "{kind, select, user_menu {member menu “{name}”} message_menu {message menu “{name}”} modal {form “{name}”} button {button “{name}”} select {choice menu “{name}”} contains {message containing “{name}”} custom {custom event “{name}”} other {webhook “{name}”}}",
    "{kind, select, user_menu {menu de membre « {name} »} message_menu {menu de message « {name} »} modal {formulaire « {name} »} button {bouton « {name} »} select {menu de choix « {name} »} contains {message contenant « {name} »} custom {événement personnalisé « {name} »} other {webhook « {name} »}}",
    { kind, name },
  );
}

function reaction(
  added: boolean,
  emoji: string | undefined,
  message: string | undefined,
  say: Say,
) {
  return say(
    "{added, select, yes {reaction added} other {reaction removed}}{emoji}{message, select, none {} other { on {message}}}",
    "{added, select, yes {réaction ajoutée} other {réaction retirée}}{emoji}{message, select, none {} other { sur {message}}}",
    { added: added ? "yes" : "no", emoji: emoji ? ` ${emoji}` : "", message: message ?? "none" },
  );
}

function automod(rule: string | undefined, say: Say): string {
  return rule
    ? say("AutoMod rule {rule}", "règle AutoMod {rule}", { rule })
    : say("AutoMod acts", "AutoMod agit");
}

function interval(count: string | number, unit: string, locale: Locale, say: Say): string {
  return say("every {count} {unit}", "intervalle de {count} {unit}", {
    count,
    unit: unitWord(unit, locale),
  });
}

function shortWeekday(day: Weekday, locale: Locale): string {
  const format = new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    weekday: "short",
    timeZone: "UTC",
  });
  // 5 January 1970 was a Monday.
  return format.format(Date.UTC(1970, 0, 5 + WEEKDAYS.indexOf(day)));
}

function calendar(
  repeat: CalendarRepeat,
  time: string,
  timezone: string,
  locale: Locale,
  say: Say,
): string {
  const at = { time, timezone };
  switch (repeat.type) {
    case "daily":
      return say(
        "every day at {time} ({timezone})",
        "tous les jours à {time} ({timezone})",
        at,
      );
    case "weekly":
      return say(
        "every week ({days}) at {time} ({timezone})",
        "chaque semaine ({days}) à {time} ({timezone})",
        { ...at, days: repeat.days.map((day) => shortWeekday(day, locale)).join(", ") },
      );
    case "monthly":
      return say(
        "on day {day} of every month at {time} ({timezone})",
        "le {day} de chaque mois à {time} ({timezone})",
        { ...at, day: repeat.day },
      );
  }
}

/** The days the server's label writes, `Mon, Fri`. */
function loggedDays(names: string): Weekday[] {
  return names
    .split(", ")
    .flatMap((name) => WEEKDAYS.filter((day) => day.startsWith(name.toLowerCase())));
}

function suggestions(option: string, command: string, say: Say): string {
  return say("suggestions for “{option}” of {command}", "suggestions pour « {option} » de {command}", {
    option,
    command,
  });
}

function unixDate(date: string, say: Say): string {
  return say("Unix date {date}", "date Unix {date}", { date });
}

/** What fires a trigger, in the language `say` speaks. */
export function triggerName(trigger: Trigger, locale: Locale, say: Say): string {
  switch (trigger.type) {
    case "slash_command":
      return `/${trigger.name || say("command", "commande")}`;
    case "slash_subcommand":
      return [
        `/${trigger.command || say("command", "commande")}`,
        ...(trigger.group ? [trigger.group] : []),
        trigger.subcommand || say("subcommand", "sous-commande"),
      ].join(" ");
    case "user_command":
      return named("user_menu", trigger.name || "…", say);
    case "message_command":
      return named("message_menu", trigger.name || "…", say);
    case "modal_submit":
      return named("modal", trigger.id || "…", say);
    case "button_click":
      return named("button", trigger.id || "…", say);
    case "select_menu":
      return named("select", trigger.id || "…", say);
    case "message_contains":
      return named("contains", trigger.pattern || "…", say);
    case "reaction_add":
      return reaction(true, trigger.emoji || undefined, undefined, say);
    case "reaction_remove":
      return reaction(false, trigger.emoji || undefined, undefined, say);
    case "guild_scheduled_event":
      return eventState(trigger.kind, say);
    case "stage_instance_event":
      return stageState(trigger.kind, say);
    case "guild_expressions_update":
      return expressionsState(trigger.kind, say);
    case "automod_execution":
      return automod(trigger.rule_id || undefined, say);
    case "schedule":
      return interval(trigger.interval, trigger.unit, locale, say);
    case "at_time":
      return unixDate(trigger.timestamp ? String(trigger.timestamp) : "…", say);
    case "calendar":
      return calendar(trigger.repeat, clock(trigger), trigger.timezone.trim(), locale, say);
    case "autocomplete":
      return suggestions(trigger.option || "…", autocompleteCommand(trigger), say);
    case "voice_join":
      return voice("join", trigger.channel_id || undefined, say);
    case "voice_leave":
      return voice("leave", trigger.channel_id || undefined, say);
    case "voice_move":
      return voice("move", trigger.channel_id || undefined, say);
    case "rss_item":
      return rssItem(trigger.url || "…", say);
    case "custom_event":
      return named("custom", trigger.name || "…", say);
    case "webhook_received":
      return named("webhook", trigger.name || "…", say);
    default:
      return PLAIN[trigger.type](say);
  }
}

/** The labels the server writes in execution logs, read back in the reader's language. */
const LOGGED: ReadonlyArray<
  readonly [RegExp, (match: RegExpMatchArray, locale: Locale, say: Say) => string]
> = [
  [/^modal "?(.+?)"?$/, ([, id], _locale, say) => named("modal", id!, say)],
  [/^button "?(.+?)"?$/, ([, id], _locale, say) => named("button", id!, say)],
  [/^select menu "?(.+?)"?$/, ([, id], _locale, say) => named("select", id!, say)],
  [/^user menu "(.+)"$/, ([, name], _locale, say) => named("user_menu", name!, say)],
  [/^message menu "(.+)"$/, ([, name], _locale, say) => named("message_menu", name!, say)],
  [
    /^message contain(?:s|ing) "(.*)"$/,
    ([, pattern], _locale, say) => named("contains", pattern!, say),
  ],
  [
    /^reaction (added|removed)(?: (?!on \d)(\S+))?(?: on (\d+))?$/,
    ([, verb, emoji, message], _locale, say) => reaction(verb === "added", emoji, message, say),
  ],
  [/^scheduled event (\w+)$/, ([, kind], _locale, say) => eventState(kind!, say)],
  [/^stage instance (\w+)$/, ([, kind], _locale, say) => stageState(kind!, say)],
  [/^server (\w+) updated$/, ([, kind], _locale, say) => expressionsState(kind!, say)],
  [/^automod rule (.+)$/i, ([, id], _locale, say) => automod(id, say)],
  [/^automod execution$/i, (_match, _locale, say) => automod(undefined, say)],
  [/^every (\d+) (\w+)$/, ([, count, unit], locale, say) => interval(count!, unit!, locale, say)],
  [
    /^every day at ([\d:]+) \((.+)\)$/,
    ([, time, zone], locale, say) => calendar({ type: "daily" }, time!, zone!, locale, say),
  ],
  [
    /^every month on day (\d+) at ([\d:]+) \((.+)\)$/,
    ([, day, time, zone], locale, say) =>
      calendar({ type: "monthly", day: Number(day) }, time!, zone!, locale, say),
  ],
  [
    /^every ((?:\w{3}, )*\w{3}) at ([\d:]+) \((.+)\)$/,
    ([, days, time, zone], locale, say) =>
      calendar({ type: "weekly", days: loggedDays(days!) }, time!, zone!, locale, say),
  ],
  [
    /^suggestions for "(.+)" of (\/.+)$/,
    ([, option, command], _locale, say) => suggestions(option!, command!, say),
  ],
  [
    /^voice (join|leave|move|switch)(?: (\d+))?$/,
    ([, change, channel], _locale, say) =>
      voice(change === "join" || change === "leave" ? change : "move", channel, say),
  ],
  [/^at (?:timestamp )?(\d+)$/, ([, date], _locale, say) => unixDate(date!, say)],
  [/^RSS item (#\d+)$/, ([, rank], _locale, say) => rssItem(rank!, say)],
  [/^custom event "?(.+?)"?$/, ([, name], _locale, say) => named("custom", name!, say)],
  [/^webhook "?(.+?)"?$/, ([, name], _locale, say) => named("webhook", name!, say)],
];

const LOGGED_PLAIN: Readonly<Record<string, PlainTrigger>> = {
  "member join": "member_join",
  "member leave": "member_leave",
  "member updated": "member_update",
  "member banned": "member_ban",
  "member unbanned": "member_unban",
  "message created": "message_create",
  "message edited": "message_edit",
  "message deleted": "message_delete",
  "thread created": "thread_create",
  "channel created": "channel_create",
  "channel updated": "channel_update",
  "channel deleted": "channel_delete",
  "role created": "role_create",
  "role updated": "role_update",
  "role deleted": "role_delete",
  "invite created": "invite_create",
  "invite deleted": "invite_delete",
  "audit log entry created": "audit_log_entry_create",
  "webhooks updated": "webhooks_update",
  "poll vote added": "poll_vote_add",
  "poll vote removed": "poll_vote_remove",
  "voice state update": "voice_state_update",
  "failed run": "on_error",
};

/**
 * An execution log's trigger, which the server writes in English, in another language. Command
 * names and labels it does not know stay as they are.
 */
export function loggedTriggerName(label: string, locale: Locale, say: Say): string {
  const plain = LOGGED_PLAIN[label];
  if (plain) {
    return PLAIN[plain](say);
  }
  for (const [pattern, name] of LOGGED) {
    const match = label.match(pattern);
    if (match) {
      return name(match, locale, say);
    }
  }
  return label;
}
