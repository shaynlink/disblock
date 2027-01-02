import type * as Blockly from "blockly";
import { MAX_MESSAGE_CANVASES } from "../canvas/canvas.ts";
import { mediaId } from "../lib/media.ts";
import { messageMediaIds } from "./messageMedia.ts";
import { CANVAS_COPY, canvasProblemText } from "../canvas/copy.ts";
import { canvasProblems } from "../canvas/resolve.ts";
import type {
  AttachmentSpec,
  ButtonSpec,
  CommandOption,
  ComponentRow,
  Embed,
  Expr,
  Handler,
  ImageSpec,
  ModalInputSpec,
  PollSpec,
  Program,
  Scope,
  Statement,
  Subflow,
  Trigger,
} from "../types.ts";
import {
  type ComponentRowNode,
  type EmbedNode,
  type ExprNode,
  GenerateError,
  type HandlerNode,
  type StatementNode,
  type SubflowNode,
  generateProgramWithMap,
} from "./generate.ts";
import { botCanvases, canvasBlocks } from "./botCanvases.ts";
import { MAX_PAGE_ITEMS, RESERVED_ID_PREFIX } from "./ownButtons.ts";
import { calendarLabel, isTimezone } from "./calendar.ts";
import { unavailableVariables } from "./textVariables.ts";
import {
  type TranslatableText,
  blockTranslations,
  clashingTexts,
  languageName,
  listTranslatableCommands,
  translatedLocales,
  translationProblem,
  translationProblemText,
} from "./translations.ts";
import { endlessLoops, valueWarnings } from "./valueChecks.ts";
import { APP_COPY, type AppCopy } from "../lib/i18nCopy.ts";
import { DISCORD_LIMITS, DISCORD_LOCALES } from "../discord/discordLimits.ts";
import { statementBranches } from "./nestedStatements.ts";
import { triggerName } from "./triggerNames.ts";
import { sayIn } from "../lib/say.ts";
import { actionWord, blockLocale, say, scopeWord } from "./wording.ts";
import { translated } from "../i18n/catalog.ts";
import { isLayout, isLayoutComponent, layoutSize } from "../discord/layout.ts";
import {
  type AutocompleteTrigger,
  autocompleteCommand,
  commandOptions,
  isAllowedInSuggestions,
} from "./autocomplete.ts";

export type IssueSeverity = "error" | "warning";
export type IssueCategory =
  | "discord_limit"
  | "id"
  | "missing_value"
  | "compatibility"
  | "structure";

export interface EditorIssue {
  id: string;
  severity: IssueSeverity;
  category: IssueCategory;
  blockId: string;
  triggerLabel: string;
  message: string;
}

const TRIGGER_BLOCK_TYPES = new Set([
  "slash_command",
  "slash_subcommand",
  "autocomplete",
  "user_command",
  "message_command",
  "modal_submit",
  "member_join",
  "member_leave",
  "member_update",
  "member_ban",
  "member_unban",
  "message_contains",
  "message_edit",
  "message_delete",
  "reaction_add",
  "reaction_remove",
  "thread_create",
  "channel_create",
  "channel_delete",
  "role_create",
  "role_delete",
  "invite_create",
  "invite_delete",
  "guild_scheduled_event",
  "audit_log_entry_create",
  "stage_instance_event",
  "webhooks_update",
  "guild_expressions_update",
  "automod_execution",
  "poll_vote_add",
  "poll_vote_remove",
  "voice_state_update",
  "voice_join",
  "voice_leave",
  "voice_move",
  "button_click",
  "select_menu_trigger",
  "schedule",
  "rss_item",
  "at_time",
  "calendar",
  "custom_event",
  "on_error",
  "webhook_received",
]);

const INTERACTION_TRIGGERS = new Set<Trigger["type"]>([
  "slash_command",
  "slash_subcommand",
  "user_command",
  "message_command",
  "modal_submit",
  "button_click",
  "select_menu",
]);

/** The triggers that read the options of a command. */
const COMMAND_TRIGGERS = new Set<Trigger["type"]>([
  "slash_command",
  "slash_subcommand",
  "autocomplete",
]);

const MESSAGE_TRIGGERS = new Set<Trigger["type"]>([
  "message_contains",
  "message_edit",
  "message_command",
  "reaction_add",
  "reaction_remove",
]);

const NO_MEMBER_TRIGGERS = new Set<Trigger["type"]>([
  "member_leave",
  "member_unban",
  "message_delete",
  "channel_create",
  "channel_delete",
  "role_create",
  "role_delete",
  "invite_delete",
  "audit_log_entry_create",
  "stage_instance_event",
  "webhooks_update",
  "guild_expressions_update",
  "schedule",
  "rss_item",
  "at_time",
  "calendar",
  "webhook_received",
]);

const SERVER_ACTION_TYPES = new Set([
  "create_channel",
  "create_temporary_voice",
  "delete_channel",
  "update_channel",
  "set_channel_permission",
  "add_role",
  "remove_role",
  "set_member_role",
  "set_nickname",
  "timeout",
  "remove_timeout",
  "kick",
  "ban",
  "unban",
  "warn_member",
  "remove_warning",
  "clear_warnings",
  "warning_count",
  "warnings",
  "moderate_voice",
  "create_role",
  "update_role",
  "set_role_position",
  "delete_role",
  "update_guild",
  "update_guild_widget",
  "update_guild_rules_channel",
  "update_guild_public_updates_channel",
  "update_guild_system_channel",
  "create_automod_rule",
  "update_automod_rule",
  "delete_automod_rule",
]);

function actionsUseServerFeature(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(actionsUseServerFeature);
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    (typeof record.type === "string" && SERVER_ACTION_TYPES.has(record.type)) ||
    Object.values(record).some(actionsUseServerFeature)
  );
}

/** Triggers that run on a timer, without anyone behind them. */
const TIMER_TRIGGERS = new Set<Trigger["type"]>(["schedule", "at_time", "calendar"]);
const NO_GUILD_TRIGGERS = new Set<Trigger["type"]>([
  ...TIMER_TRIGGERS,
  "rss_item",
  "webhook_received",
]);

function supportsVariableScope(trigger: Trigger | null, scope: Scope): boolean {
  if (!trigger || scope === "local") {
    return true;
  }
  if (scope === "bot") {
    return !TIMER_TRIGGERS.has(trigger.type);
  }
  return !NO_GUILD_TRIGGERS.has(trigger.type);
}

const MAX_U64 = 18_446_744_073_709_551_615n;
const MIN_INT_OPT = -9_007_199_254_740_991n;
const MAX_INT_OPT = 9_007_199_254_740_991n;
const MAX_NUM_OPT = 9_007_199_254_740_992;
const VALID_ARCHIVE_MINUTES = new Set([60, 1440, 4320, 10080]);
const utf8Encoder = new TextEncoder();

function charLen(value: string): number {
  let count = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
      }
    }
    count += 1;
  }
  return count;
}

export function isValidDiscordName(name: string): boolean {
  return (
    name.length > 0 && name.length <= DISCORD_LIMITS.MAX_NAME_LEN && /^[a-z0-9_-]+$/.test(name)
  );
}

export function isValidVariableName(name: string): boolean {
  return name.length > 0 && name.length <= DISCORD_LIMITS.MAX_NAME_LEN && /^[a-z0-9_]+$/.test(name);
}

function isStorageMutation(statement: Statement): boolean {
  return [
    "set_variable",
    "set_stored_variable",
    "set_variable_ttl",
    "change_variable",
    "compare_and_set_variable",
    "delete_variable",
    "append_variable_list",
    "remove_variable_list",
    "set_variable_object_field",
    "transaction",
    "acquire_mutex",
    "release_mutex",
    "set_score",
    "change_score",
    "warn_member",
    "remove_warning",
    "clear_warnings",
  ].includes(statement.type);
}

function isParallelSafeStatement(statement: Statement): boolean {
  return ["http_request", "increment_metric", "notify_owner", "debug_log", "trace_branch"].includes(
    statement.type,
  );
}

function isRetryTimeoutSafeStatement(statement: Statement): boolean {
  return (
    statement.type === "discord_read" ||
    statement.type === "trigger_typing" ||
    (statement.type === "http_request" && statement.method === "get")
  );
}

export function isValidSnowflakeId(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d{17,20}$/.test(trimmed)) {
    return false;
  }
  const parsed = BigInt(trimmed);
  return parsed > 0n && parsed <= MAX_U64;
}

export function isValidComponentId(value: string): boolean {
  const trimmed = value.trim();
  return (
    value.length > 0 &&
    trimmed.length > 0 &&
    value === trimmed &&
    !value.startsWith(RESERVED_ID_PREFIX) &&
    charLen(value) <= DISCORD_LIMITS.MAX_CUSTOM_ID_LEN
  );
}

/** Why an ID that {@link isValidComponentId} refuses cannot be used. */
function componentIdProblem(id: string, what: string): string {
  return id.startsWith(RESERVED_ID_PREFIX)
    ? say(
        '{what} cannot start with "{prefix}": Disblock keeps it for its own buttons.',
        "{what} : un ID ne peut pas commencer par « {prefix} », que Disblock garde pour ses propres boutons.",
        { what, prefix: RESERVED_ID_PREFIX },
      )
    : say("{what} must be 1–100 characters.", "{what} : l'ID doit faire 1 à 100 caractères.", {
        what,
      });
}

export function isValidHexColor(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return true;
  }
  const hex = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
  return /^[0-9a-fA-F]{6}$/.test(hex);
}

export function isValidHttpUrl(
  value: string,
  maxLen: number = DISCORD_LIMITS.MAX_URL_LEN,
): boolean {
  const trimmed = value.trim();
  if (!trimmed || charLen(trimmed) > maxLen || /\s/.test(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("https://")) {
    return trimmed.length > "https://".length;
  }
  if (trimmed.startsWith("http://")) {
    return trimmed.length > "http://".length;
  }
  return false;
}

function wrongImage(): string {
  return say(
    "Choose an image of your Cloud, or type an address starting with http:// or https://.",
    "Choisissez une image de votre Cloud, ou tapez une adresse qui commence par http:// ou https://.",
  );
}

/** The address of an image of a message: on the web, or in the Cloud. */
export function isValidImageUrl(value: string): boolean {
  return mediaId(value) !== null || isValidHttpUrl(value);
}

export function isValidImageDataUri(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 10_000_000) return false;
  const match = /^data:image\/(?:png|jpe?g|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(trimmed);
  if (!match) return false;
  try {
    atob(match[1]);
    return true;
  } catch {
    return false;
  }
}

export function isValidBase64(value: string, maxBytes?: number): boolean {
  const trimmed = value.trim();
  if (!trimmed || !/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) return false;
  try {
    return maxBytes === undefined || atob(trimmed).length <= maxBytes;
  } catch {
    return false;
  }
}

/** Same limit as the server. */
const MAX_EMOJI_TEMPLATE_LENGTH = 100;

export function isValidDiscordEmoji(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed.includes(":")) {
    const innerRaw =
      trimmed.startsWith("<") && trimmed.endsWith(">") ? trimmed.slice(1, -1) : trimmed;
    const withoutPrefix = innerRaw.startsWith("a:")
      ? innerRaw.slice(2)
      : innerRaw.startsWith(":")
        ? innerRaw.slice(1)
        : innerRaw;
    const colon = withoutPrefix.indexOf(":");
    if (colon < 0) {
      return false;
    }
    const name = withoutPrefix.slice(0, colon);
    const id = withoutPrefix.slice(colon + 1);
    return /^[a-zA-Z0-9_]{2,32}$/.test(name) && isValidSnowflakeId(id);
  }
  // `1️⃣` is the digit itself, enclosed in a keycap.
  if (/[a-zA-Z0-9\s]/.test(trimmed) && !/^\d\u{fe0f}*\u{20e3}$/u.test(trimmed)) {
    return false;
  }
  return utf8Encoder.encode(trimmed).length <= 64;
}

/** An emoji an action uses: as is, or from variables, which the bot reads as it runs. */
function isEmojiOrTemplate(value: string): boolean {
  return /\{[^{}]+\}/.test(value)
    ? value.trim().length <= MAX_EMOJI_TEMPLATE_LENGTH
    : isValidDiscordEmoji(value);
}

function triggerSummary(trigger: Trigger): string {
  const locale = blockLocale();
  if (locale !== "en") {
    return triggerName(trigger, locale, sayIn(locale));
  }
  switch (trigger.type) {
    case "slash_command":
      return `/${trigger.name || "command"}`;
    case "slash_subcommand":
      return trigger.group
        ? `/${trigger.command || "cmd"} ${trigger.group} ${trigger.subcommand || "sub"}`
        : `/${trigger.command || "cmd"} ${trigger.subcommand || "sub"}`;
    case "user_command":
      return `User menu "${trigger.name || "…"}"`;
    case "message_command":
      return `Message menu "${trigger.name || "…"}"`;
    case "modal_submit":
      return `Modal "${trigger.id || "…"}"`;
    case "button_click":
      return `Button "${trigger.id || "…"}"`;
    case "select_menu":
      return `Select menu "${trigger.id || "…"}"`;
    case "message_contains":
      return `Message contains "${trigger.pattern || "…"}"`;
    case "schedule":
      return `Every ${trigger.interval} ${trigger.unit}`;
    case "autocomplete":
      return `Suggestions for "${trigger.option || "…"}" of ${autocompleteCommand(trigger)}`;
    case "calendar":
      return calendarLabel(trigger);
    case "on_error":
      return "Failed run";
    case "webhook_received":
      return `Webhook "${trigger.name || "…"}"`;
    default:
      return trigger.type.replace(/_/g, " ");
  }
}

function isValidDescription(value: string): boolean {
  const len = charLen(value);
  return len > 0 && len <= DISCORD_LIMITS.MAX_DESCRIPTION_LEN && value.trim().length > 0;
}

/** Where a command is available, in the form two subcommands are compared in. */
function commandPlacementKey(
  command: Pick<
    Extract<Trigger, { type: "slash_subcommand" }>,
    "contexts" | "integration_types" | "nsfw"
  >,
): string {
  return JSON.stringify([
    command.contexts ?? ["guild"],
    command.integration_types ?? ["guild_install"],
    command.nsfw ?? false,
  ]);
}

class Validator {
  readonly issues: EditorIssue[] = [];
  /** The options that the trigger being checked can read; null for a trigger without command. */
  options: readonly CommandOption[] | null = null;
  private seenCounter = 0;

  push(
    severity: IssueSeverity,
    category: IssueCategory,
    blockId: string,
    triggerLabel: string,
    message: string,
  ): void {
    this.seenCounter += 1;
    this.issues.push({
      id: `${blockId}:${this.seenCounter}`,
      severity,
      category,
      blockId,
      triggerLabel,
      message,
    });
  }

  checkRequiredText(
    value: string,
    max: number,
    field: string,
    blockId: string,
    triggerLabel: string,
  ): void {
    if (!value.trim()) {
      this.push(
        "error",
        "missing_value",
        blockId,
        triggerLabel,
        say("{field} cannot be empty.", "{field} : ce champ ne peut pas être vide.", { field }),
      );
      return;
    }
    if (charLen(value) > max) {
      this.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          "{field} exceeds Discord's {max}-character limit ({charLen}/{max}).",
          "{field} : la limite de Discord est de {max} caractères ({charLen}/{max}).",
          { field, max, charLen: charLen(value) },
        ),
      );
    }
  }

  checkOptionalText(
    value: string | undefined,
    max: number,
    field: string,
    blockId: string,
    triggerLabel: string,
  ): void {
    if (!value || !value.trim()) {
      return;
    }
    if (charLen(value) > max) {
      this.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          "{field} exceeds Discord's {max}-character limit ({charLen}/{max}).",
          "{field} : la limite de Discord est de {max} caractères ({charLen}/{max}).",
          { field, max, charLen: charLen(value) },
        ),
      );
    }
  }

  checkIdOrTemplate(value: string, label: string, blockId: string, triggerLabel: string): void {
    const trimmed = value.trim();
    if (!trimmed) {
      this.push(
        "error",
        "missing_value",
        blockId,
        triggerLabel,
        say("{label} cannot be empty.", "{label} : ce champ ne peut pas être vide.", { label }),
      );
      return;
    }
    if (charLen(trimmed) > DISCORD_LIMITS.MAX_ID_TEMPLATE_LEN) {
      this.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          "{label} cannot exceed {max_id_template_len} characters.",
          "{label} : {max_id_template_len} caractères au maximum.",
          { label, max_id_template_len: DISCORD_LIMITS.MAX_ID_TEMPLATE_LEN },
        ),
      );
      return;
    }
    if (!trimmed.includes("{") && !trimmed.includes("}") && !isValidSnowflakeId(trimmed)) {
      this.push(
        "error",
        "id",
        blockId,
        triggerLabel,
        say(
          '"{trimmed}" is not a valid Discord snowflake ID (17–20 digits) or {placeholder}.',
          "« {trimmed} » n'est pas un ID Discord valide (17 à 20 chiffres) ni un {placeholder}.",
          { trimmed },
        ),
      );
    }
  }
}

function validateOptions(
  v: Validator,
  options: CommandOption[],
  optionBlockIds: string[],
  triggerLabel: string,
): void {
  if (options.length > DISCORD_LIMITS.MAX_OPTIONS && optionBlockIds[DISCORD_LIMITS.MAX_OPTIONS]) {
    v.push(
      "error",
      "discord_limit",
      optionBlockIds[DISCORD_LIMITS.MAX_OPTIONS],
      triggerLabel,
      say(
        "Discord allows at most {max_options} options per command.",
        "Discord accepte au plus {max_options} options par commande.",
        { max_options: DISCORD_LIMITS.MAX_OPTIONS },
      ),
    );
  }

  const seenNames = new Set<string>();
  let optionalSeen = false;

  for (let i = 0; i < options.length; i += 1) {
    const opt = options[i];
    const blockId = optionBlockIds[i];
    if (!blockId) {
      continue;
    }
    if (!isValidDiscordName(opt.name)) {
      v.push(
        "error",
        "missing_value",
        blockId,
        triggerLabel,
        say(
          'Option name "{optName}" must be 1–32 lowercase letters, digits, "-" or "_".',
          "Le nom d'option « {optName} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
          { optName: opt.name },
        ),
      );
    } else if (seenNames.has(opt.name)) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" is defined more than once.',
          "L'option « {optName} » est définie plusieurs fois.",
          { optName: opt.name },
        ),
      );
    } else {
      seenNames.add(opt.name);
    }

    if (!isValidDescription(opt.description)) {
      v.push(
        "error",
        opt.description.trim() ? "discord_limit" : "missing_value",
        blockId,
        triggerLabel,
        say(
          'Option "{name}" description must be 1–100 characters.',
          "La description de l'option « {name} » doit faire 1 à 100 caractères.",
          { name: opt.name || "?" },
        ),
      );
    }

    if (opt.required && optionalSeen) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        say(
          'Required option "{optName}" must come before optional options.',
          "L'option obligatoire « {optName} » doit venir avant les options facultatives.",
          { optName: opt.name },
        ),
      );
    }
    if (!opt.required) {
      optionalSeen = true;
    }

    validateOptionChoicesAndConstraints(v, opt, blockId, triggerLabel);
  }
}

function validateOptionChoicesAndConstraints(
  v: Validator,
  opt: CommandOption,
  blockId: string,
  triggerLabel: string,
): void {
  const choices = opt.choices ?? [];
  const autocomplete = opt.autocomplete ?? [];
  const supportsChoices = opt.kind === "string" || opt.kind === "integer" || opt.kind === "number";

  if ((choices.length > 0 || autocomplete.length > 0) && !supportsChoices) {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      say(
        'Option "{optName}" supports choices only for text, integer, or decimal kinds.',
        "L'option « {optName} » n'accepte des choix que si elle est de type texte, nombre entier ou nombre décimal.",
        { optName: opt.name },
      ),
    );
  }
  if (choices.length > 0 && autocomplete.length > 0) {
    v.push(
      "error",
      "structure",
      blockId,
      triggerLabel,
      say(
        'Option "{optName}" cannot use both fixed choices and autocomplete suggestions.',
        "L'option « {optName} » ne peut pas avoir à la fois des choix fixes et des suggestions.",
        { optName: opt.name },
      ),
    );
  }
  if (
    choices.length > DISCORD_LIMITS.MAX_CHOICES ||
    autocomplete.length > DISCORD_LIMITS.MAX_CHOICES
  ) {
    v.push(
      "error",
      "discord_limit",
      blockId,
      triggerLabel,
      say(
        'Option "{optName}" can have at most {max_choices} choices.',
        "L'option « {optName} » peut avoir au plus {max_choices} choix.",
        { optName: opt.name, max_choices: DISCORD_LIMITS.MAX_CHOICES },
      ),
    );
  }

  for (const choice of choices) {
    if (!choice.name.trim() || charLen(choice.name) > DISCORD_LIMITS.MAX_CHOICE_NAME_LEN) {
      v.push(
        "error",
        "missing_value",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" has an invalid choice label "{choiceName}".',
          "L'option « {optName} » a un libellé de choix invalide : « {choiceName} ».",
          { optName: opt.name, choiceName: choice.name },
        ),
      );
    }
    validateChoiceValue(v, opt, choice.value, blockId, triggerLabel);
  }
  for (const suggestion of autocomplete) {
    validateChoiceValue(v, opt, suggestion, blockId, triggerLabel);
  }

  const hasValueBounds = opt.min_value !== undefined || opt.max_value !== undefined;
  const hasLengthBounds = opt.min_length !== undefined || opt.max_length !== undefined;

  if (hasValueBounds && opt.kind !== "integer" && opt.kind !== "number") {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      say(
        'Min/max value on "{optName}" only applies to integer or decimal options.',
        "Le minimum et le maximum de « {optName} » ne valent que pour les nombres entiers ou décimaux.",
        { optName: opt.name },
      ),
    );
  }
  if (hasLengthBounds && opt.kind !== "string") {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      say(
        'Min/max length on "{optName}" only applies to text options.',
        "Les longueurs minimale et maximale de « {optName} » ne valent que pour les options de texte.",
        { optName: opt.name },
      ),
    );
  }
  if ((opt.channel_types?.length ?? 0) > 0 && opt.kind !== "channel") {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      say(
        'Channel type filters on "{optName}" only apply to channel options.',
        "Les types de salon de « {optName} » ne valent que pour les options de salon.",
        { optName: opt.name },
      ),
    );
  }
  if ((opt.file_types?.length ?? 0) > 0 && opt.kind !== "attachment") {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      say(
        'Attachment file types on "{optName}" only apply to attachment options.',
        "Les types de fichier de « {optName} » ne valent que pour les options de fichier.",
        { optName: opt.name },
      ),
    );
  }

  if (opt.kind === "integer") {
    const min = parseIntegerBound(opt.min_value);
    const max = parseIntegerBound(opt.max_value);
    if (opt.min_value !== undefined && min === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" has an invalid minimum integer value.',
          "L'option « {optName} » a un minimum entier invalide.",
          { optName: opt.name },
        ),
      );
    }
    if (opt.max_value !== undefined && max === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" has an invalid maximum integer value.',
          "L'option « {optName} » a un maximum entier invalide.",
          { optName: opt.name },
        ),
      );
    }
    if (min !== null && max !== null && min > max) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" minimum value exceeds its maximum.',
          "Le minimum de l'option « {optName} » dépasse son maximum.",
          { optName: opt.name },
        ),
      );
    }
  } else if (opt.kind === "number") {
    const min = parseNumberBound(opt.min_value);
    const max = parseNumberBound(opt.max_value);
    if (opt.min_value !== undefined && min === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" has an invalid minimum decimal value.',
          "L'option « {optName} » a un minimum décimal invalide.",
          { optName: opt.name },
        ),
      );
    }
    if (opt.max_value !== undefined && max === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" has an invalid maximum decimal value.',
          "L'option « {optName} » a un maximum décimal invalide.",
          { optName: opt.name },
        ),
      );
    }
    if (min !== null && max !== null && min > max) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" minimum value exceeds its maximum.',
          "Le minimum de l'option « {optName} » dépasse son maximum.",
          { optName: opt.name },
        ),
      );
    }
  } else if (opt.kind === "string") {
    const min = parseStringLengthBound(opt.min_length, true);
    const max = parseStringLengthBound(opt.max_length, false);
    if (opt.min_length !== undefined && min === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" min length must be 0–6000.',
          "La longueur minimale de l'option « {optName} » doit être comprise entre 0 et 6000.",
          { optName: opt.name },
        ),
      );
    }
    if (opt.max_length !== undefined && max === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" max length must be 1–6000.',
          "La longueur maximale de l'option « {optName} » doit être comprise entre 1 et 6000.",
          { optName: opt.name },
        ),
      );
    }
    if (min !== null && max !== null && min > max) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" min length exceeds max length.',
          "La longueur minimale de l'option « {optName} » dépasse sa longueur maximale.",
          { optName: opt.name },
        ),
      );
    }
  } else if (opt.kind === "attachment" && opt.file_types) {
    if (opt.file_types.length > DISCORD_LIMITS.MAX_ATTACHMENT_FILE_TYPES) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          'Option "{optName}" allows at most {max_attachment_file_types} attachment types.',
          "L'option « {optName} » accepte au plus {max_attachment_file_types} types de fichier.",
          {
            optName: opt.name,
            max_attachment_file_types: DISCORD_LIMITS.MAX_ATTACHMENT_FILE_TYPES,
          },
        ),
      );
    }
    const seen = new Set<string>();
    for (const raw of opt.file_types) {
      const trimmed = raw.trim();
      const valid =
        trimmed === "image" ||
        trimmed === "video" ||
        trimmed === "audio" ||
        (trimmed.startsWith(".") && trimmed.length > 1 && !/[\s/\\]/.test(trimmed));
      if (!valid || seen.has(trimmed)) {
        v.push(
          "error",
          "structure",
          blockId,
          triggerLabel,
          say(
            'Option "{optName}" has invalid or duplicate file filter "{raw}".',
            "L'option « {optName} » a un filtre de fichier invalide ou en double : « {raw} ».",
            { optName: opt.name, raw },
          ),
        );
        break;
      }
      seen.add(trimmed);
    }
  }
}

function validateChoiceValue(
  v: Validator,
  opt: CommandOption,
  value: string,
  blockId: string,
  triggerLabel: string,
): void {
  const trimmed = value.trim();
  if (!trimmed) {
    v.push(
      "error",
      "missing_value",
      blockId,
      triggerLabel,
      say(
        'Option "{optName}" has an empty choice value.',
        "L'option « {optName} » a un choix sans valeur.",
        { optName: opt.name },
      ),
    );
    return;
  }
  if (opt.kind === "string" && charLen(value) > DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN) {
    v.push(
      "error",
      "discord_limit",
      blockId,
      triggerLabel,
      say(
        'Choice value "{value}" exceeds {max_choice_value_len} characters.',
        "La valeur de choix « {value} » dépasse {max_choice_value_len} caractères.",
        { value, max_choice_value_len: DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN },
      ),
    );
  } else if (opt.kind === "integer" && !/^-?\d+$/.test(trimmed)) {
    v.push(
      "error",
      "structure",
      blockId,
      triggerLabel,
      say(
        'Choice value "{value}" must be a whole integer.',
        "La valeur de choix « {value} » doit être un nombre entier.",
        { value },
      ),
    );
  } else if (opt.kind === "number" && !Number.isFinite(Number(trimmed))) {
    v.push(
      "error",
      "structure",
      blockId,
      triggerLabel,
      say(
        'Choice value "{value}" must be a valid number.',
        "La valeur de choix « {value} » doit être un nombre valide.",
        { value },
      ),
    );
  }
}

function parseIntegerBound(value: string | undefined): bigint | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = BigInt(trimmed);
    return parsed >= MIN_INT_OPT && parsed <= MAX_INT_OPT ? parsed : null;
  } catch {
    return null;
  }
}

function parseNumberBound(value: string | undefined): number | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && Math.abs(parsed) <= MAX_NUM_OPT ? parsed : null;
}

function parseStringLengthBound(value: string | undefined, allowZero: boolean): number | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed > DISCORD_LIMITS.MAX_OPTION_STRING_LENGTH) {
    return null;
  }
  return allowZero || parsed > 0 ? parsed : null;
}

function embedCharCount(embed: Embed): number {
  let total = 0;
  if (embed.title?.trim()) total += charLen(embed.title);
  if (embed.description?.trim()) total += charLen(embed.description);
  if (embed.author?.name.trim()) total += charLen(embed.author.name);
  if (embed.footer?.text.trim()) total += charLen(embed.footer.text);
  for (const field of embed.fields) {
    if (field.name.trim()) total += charLen(field.name);
    if (field.value.trim()) total += charLen(field.value);
  }
  return total;
}

function validateEmbeds(
  v: Validator,
  embeds: Embed[] | undefined,
  embedNodes: EmbedNode[] | undefined,
  blockId: string,
  triggerLabel: string,
): void {
  if (!embeds || embeds.length === 0) {
    return;
  }
  if (embeds.length > DISCORD_LIMITS.MAX_EMBEDS) {
    const targetId = embedNodes?.[DISCORD_LIMITS.MAX_EMBEDS]?.blockId ?? blockId;
    v.push(
      "error",
      "discord_limit",
      targetId,
      triggerLabel,
      say(
        "Discord allows at most {max_embeds} embeds per message.",
        "Discord accepte au plus {max_embeds} embeds par message.",
        { max_embeds: DISCORD_LIMITS.MAX_EMBEDS },
      ),
    );
  }
  let totalChars = 0;
  for (let i = 0; i < embeds.length; i += 1) {
    const embed = embeds[i];
    const node = embedNodes?.[i];
    const embedBlockId = node?.blockId ?? blockId;

    v.checkOptionalText(
      embed.title,
      DISCORD_LIMITS.MAX_EMBED_TITLE_LEN,
      say("Embed title", "Titre de l'embed"),
      embedBlockId,
      triggerLabel,
    );
    v.checkOptionalText(
      embed.description,
      DISCORD_LIMITS.MAX_EMBED_DESCRIPTION_LEN,
      say("Embed description", "Description de l'embed"),
      embedBlockId,
      triggerLabel,
    );
    if (embed.color && !isValidHexColor(embed.color)) {
      v.push(
        "error",
        "structure",
        embedBlockId,
        triggerLabel,
        say(
          '"{color}" is not a valid hex color like #5865F2.',
          "« {color} » n'est pas une couleur hexadécimale valide, comme #5865F2.",
          { color: embed.color },
        ),
      );
    }
    if (embed.url !== undefined && !isValidHttpUrl(embed.url)) {
      v.push(
        "error",
        "structure",
        node?.titleUrlBlockId ?? embedBlockId,
        triggerLabel,
        say(
          "Embed title URL must start with http:// or https://.",
          "L'URL du titre de l'embed doit commencer par http:// ou https://.",
        ),
      );
    }
    if (embed.thumbnail_url !== undefined && !isValidImageUrl(embed.thumbnail_url)) {
      v.push(
        "error",
        "structure",
        node?.thumbnailBlockId ?? embedBlockId,
        triggerLabel,
        wrongImage(),
      );
    }
    if (embed.image_url !== undefined && !isValidImageUrl(embed.image_url)) {
      v.push("error", "structure", node?.imageBlockId ?? embedBlockId, triggerLabel, wrongImage());
    }
    if (embed.author) {
      const authorBlockId = node?.authorBlockId ?? embedBlockId;
      v.checkRequiredText(
        embed.author.name,
        DISCORD_LIMITS.MAX_EMBED_AUTHOR_NAME_LEN,
        say("Embed author name", "Nom de l'auteur de l'embed"),
        authorBlockId,
        triggerLabel,
      );
      if (embed.author.url && !isValidHttpUrl(embed.author.url)) {
        v.push(
          "error",
          "structure",
          authorBlockId,
          triggerLabel,
          say(
            "Author link URL must start with http:// or https://.",
            "L'URL du lien de l'auteur doit commencer par http:// ou https://.",
          ),
        );
      }
      if (embed.author.icon_url && !isValidImageUrl(embed.author.icon_url)) {
        v.push("error", "structure", authorBlockId, triggerLabel, wrongImage());
      }
    }
    if (embed.footer) {
      const footerBlockId = node?.footerBlockId ?? embedBlockId;
      v.checkRequiredText(
        embed.footer.text,
        DISCORD_LIMITS.MAX_EMBED_FOOTER_TEXT_LEN,
        say("Embed footer text", "Pied de page de l'embed"),
        footerBlockId,
        triggerLabel,
      );
      if (embed.footer.icon_url && !isValidImageUrl(embed.footer.icon_url)) {
        v.push("error", "structure", footerBlockId, triggerLabel, wrongImage());
      }
    }
    if (embed.fields.length > DISCORD_LIMITS.MAX_EMBED_FIELDS) {
      v.push(
        "error",
        "discord_limit",
        node?.fieldBlockIds[DISCORD_LIMITS.MAX_EMBED_FIELDS] ?? embedBlockId,
        triggerLabel,
        say(
          "An embed can have at most {max_embed_fields} fields.",
          "Un embed peut avoir au plus {max_embed_fields} champs.",
          { max_embed_fields: DISCORD_LIMITS.MAX_EMBED_FIELDS },
        ),
      );
    }
    for (let f = 0; f < embed.fields.length; f += 1) {
      const field = embed.fields[f];
      const fieldBlockId = node?.fieldBlockIds[f] ?? embedBlockId;
      v.checkRequiredText(
        field.name,
        DISCORD_LIMITS.MAX_EMBED_FIELD_NAME_LEN,
        say("Embed field name", "Nom du champ d'embed"),
        fieldBlockId,
        triggerLabel,
      );
      v.checkRequiredText(
        field.value,
        DISCORD_LIMITS.MAX_EMBED_FIELD_VALUE_LEN,
        say("Embed field value", "Valeur du champ d'embed"),
        fieldBlockId,
        triggerLabel,
      );
    }

    const hasContent =
      Boolean(embed.title?.trim()) ||
      Boolean(embed.description?.trim()) ||
      Boolean(embed.author) ||
      Boolean(embed.footer) ||
      Boolean(embed.thumbnail_url) ||
      Boolean(embed.image_url) ||
      embed.fields.length > 0;
    if (!hasContent) {
      v.push(
        "error",
        "missing_value",
        embedBlockId,
        triggerLabel,
        say(
          "An embed needs a title, description, author, footer, image, or field.",
          "Un embed a besoin d'un titre, d'une description, d'un auteur, d'un pied de page, d'une image ou d'un champ.",
        ),
      );
    }

    const chars = embedCharCount(embed);
    totalChars += chars;
    if (
      chars > DISCORD_LIMITS.MAX_EMBED_TOTAL_LEN ||
      totalChars > DISCORD_LIMITS.MAX_EMBED_TOTAL_LEN
    ) {
      v.push(
        "error",
        "discord_limit",
        embedBlockId,
        triggerLabel,
        say(
          "Embed text exceeds Discord's {max_embed_total_len}-character limit per message.",
          "Le texte des embeds dépasse la limite de Discord de {max_embed_total_len} caractères par message.",
          { max_embed_total_len: DISCORD_LIMITS.MAX_EMBED_TOTAL_LEN },
        ),
      );
    }
  }
}

/** The checks of a button, in a row or on the right of a section. */
function validateButton(
  v: Validator,
  btn: ButtonSpec,
  btnBlockId: string,
  seenIds: Set<string>,
  triggerLabel: string,
): void {
  v.checkOptionalText(
    btn.label,
    DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN,
    say("Button label", "Libellé du bouton"),
    btnBlockId,
    triggerLabel,
  );
  if (btn.emoji && !isEmojiOrTemplate(btn.emoji)) {
    v.push(
      "error",
      "structure",
      btnBlockId,
      triggerLabel,
      say(
        '"{emoji}" is not a valid Discord emoji.',
        "« {emoji} » n'est pas un emoji Discord valide.",
        { emoji: btn.emoji },
      ),
    );
  }
  if (!btn.label?.trim() && !btn.emoji?.trim()) {
    v.push(
      "error",
      "missing_value",
      btnBlockId,
      triggerLabel,
      say("A button needs a label or an emoji.", "Un bouton a besoin d'un libellé ou d'un emoji."),
    );
  }
  if (btn.type === "action") {
    if (!isValidComponentId(btn.id)) {
      v.push(
        "error",
        "missing_value",
        btnBlockId,
        triggerLabel,
        componentIdProblem(btn.id, say("Button ID", "ID du bouton")),
      );
    } else if (seenIds.has(btn.id)) {
      v.push(
        "error",
        "structure",
        btnBlockId,
        triggerLabel,
        say(
          'Component ID "{btnId}" is duplicated in this message.',
          "L'ID « {btnId} » est utilisé plusieurs fois dans ce message.",
          { btnId: btn.id },
        ),
      );
    } else {
      seenIds.add(btn.id);
    }
  } else if (!isValidHttpUrl(btn.url, DISCORD_LIMITS.MAX_BUTTON_URL_LEN)) {
    v.push(
      "error",
      "structure",
      btnBlockId,
      triggerLabel,
      say(
        "Link button URL must start with http:// or https:// (max 512 chars).",
        "L'URL du bouton lien doit commencer par http:// ou https:// (512 caractères au maximum).",
      ),
    );
  }
}

function validateImage(
  v: Validator,
  image: ImageSpec,
  imageBlockId: string,
  triggerLabel: string,
): void {
  if (!image.url.trim()) {
    v.push("error", "missing_value", imageBlockId, triggerLabel, wrongImage());
  } else if (image.url.includes("{")) {
    v.checkOptionalText(
      image.url,
      DISCORD_LIMITS.MAX_URL_LEN,
      say("Image URL", "URL de l'image"),
      imageBlockId,
      triggerLabel,
    );
  } else if (!isValidImageUrl(image.url)) {
    v.push("error", "structure", imageBlockId, triggerLabel, wrongImage());
  }
  v.checkOptionalText(
    image.description,
    DISCORD_LIMITS.MAX_IMAGE_DESCRIPTION_LEN,
    say("Image description", "Description de l'image"),
    imageBlockId,
    triggerLabel,
  );
}

/** The checks of one component, and of those a container holds. */
function validateComponent(
  v: Validator,
  row: ComponentRow,
  node: ComponentRowNode | undefined,
  parentBlockId: string,
  seenIds: Set<string>,
  triggerLabel: string,
): void {
  const rowBlockId = node?.blockId ?? parentBlockId;
  if (row.type === "text") {
    v.checkRequiredText(
      row.content,
      DISCORD_LIMITS.MAX_MESSAGE_LEN,
      say("Message text", "Texte du message"),
      rowBlockId,
      triggerLabel,
    );
  } else if (row.type === "section") {
    v.checkRequiredText(
      row.content,
      DISCORD_LIMITS.MAX_MESSAGE_LEN,
      say("Section text", "Texte de la section"),
      rowBlockId,
      triggerLabel,
    );
    const accessoryBlockId = node?.buttonBlockIds?.[0] ?? rowBlockId;
    if (row.accessory.type === "image") {
      validateImage(v, row.accessory.image, accessoryBlockId, triggerLabel);
    } else {
      validateButton(v, row.accessory.button, accessoryBlockId, seenIds, triggerLabel);
    }
  } else if (row.type === "gallery") {
    if (row.images.length === 0 || row.images.length > DISCORD_LIMITS.MAX_GALLERY_IMAGES) {
      v.push(
        "error",
        "discord_limit",
        node?.optionBlockIds?.[DISCORD_LIMITS.MAX_GALLERY_IMAGES] ?? rowBlockId,
        triggerLabel,
        say("A gallery needs 1 to {max} images.", "Une galerie a besoin de 1 à {max} images.", {
          max: DISCORD_LIMITS.MAX_GALLERY_IMAGES,
        }),
      );
    }
    row.images.forEach((image, index) => {
      validateImage(v, image, node?.optionBlockIds?.[index] ?? rowBlockId, triggerLabel);
    });
  } else if (row.type === "container") {
    if (row.components.length === 0) {
      v.push(
        "error",
        "missing_value",
        rowBlockId,
        triggerLabel,
        say(
          "A container needs at least one component.",
          "Un conteneur a besoin d'au moins un composant.",
        ),
      );
    }
    if (row.color && !isValidHexColor(row.color)) {
      v.push(
        "error",
        "structure",
        rowBlockId,
        triggerLabel,
        say(
          '"{color}" is not a valid hex color like #5865F2.',
          "« {color} » n'est pas une couleur hexadécimale valide, comme #5865F2.",
          { color: row.color },
        ),
      );
    }
    row.components.forEach((child, index) => {
      if (child.type === "container") {
        v.push(
          "error",
          "structure",
          node?.children?.[index]?.blockId ?? rowBlockId,
          triggerLabel,
          say(
            "A container cannot hold another container.",
            "Un conteneur ne peut pas contenir un autre conteneur.",
          ),
        );
      }
      validateComponent(v, child, node?.children?.[index], rowBlockId, seenIds, triggerLabel);
    });
  } else if (row.type === "buttons") {
    if (row.buttons.length === 0 || row.buttons.length > DISCORD_LIMITS.MAX_ROW_BUTTONS) {
      v.push(
        "error",
        "discord_limit",
        rowBlockId,
        triggerLabel,
        say(
          "A button row must have 1 to {max_row_buttons} buttons.",
          "Une ligne de boutons doit avoir 1 à {max_row_buttons} boutons.",
          { max_row_buttons: DISCORD_LIMITS.MAX_ROW_BUTTONS },
        ),
      );
    }
    for (let b = 0; b < row.buttons.length; b += 1) {
      const btn = row.buttons[b];
      validateButton(v, btn, node?.buttonBlockIds?.[b] ?? rowBlockId, seenIds, triggerLabel);
    }
  } else if (row.type === "select_menu") {
    if (!isValidComponentId(row.id)) {
      v.push(
        "error",
        "missing_value",
        rowBlockId,
        triggerLabel,
        componentIdProblem(row.id, say("Select menu ID", "ID du menu de choix")),
      );
    } else if (seenIds.has(row.id)) {
      v.push(
        "error",
        "structure",
        rowBlockId,
        triggerLabel,
        say(
          'Component ID "{btnId}" is duplicated in this message.',
          "L'ID « {btnId} » est utilisé plusieurs fois dans ce message.",
          { btnId: row.id },
        ),
      );
    } else {
      seenIds.add(row.id);
    }
    v.checkOptionalText(
      row.placeholder,
      DISCORD_LIMITS.MAX_SELECT_PLACEHOLDER_LEN,
      say("Select placeholder", "Indication du menu"),
      rowBlockId,
      triggerLabel,
    );

    if (row.options.length === 0 || row.options.length > DISCORD_LIMITS.MAX_SELECT_OPTIONS) {
      v.push(
        "error",
        "discord_limit",
        rowBlockId,
        triggerLabel,
        say(
          "A select menu needs 1 to {max_select_options} options.",
          "Un menu de choix a besoin de 1 à {max_select_options} options.",
          { max_select_options: DISCORD_LIMITS.MAX_SELECT_OPTIONS },
        ),
      );
    }
    const min = row.min_values ?? 1;
    const max = row.max_values ?? 1;
    if (
      min === 0 ||
      max === 0 ||
      min > max ||
      (row.options.length > 0 && max > row.options.length)
    ) {
      v.push(
        "error",
        "discord_limit",
        rowBlockId,
        triggerLabel,
        say(
          "Select min/max choices ({min}..{max}) must fit within 1..{limit}.",
          "Les choix min et max du menu ({min}..{max}) doivent rester entre 1 et {limit}.",
          { min, max, limit: Math.max(1, row.options.length) },
        ),
      );
    }
    const seenValues = new Set<string>();
    let defaults = 0;
    for (let o = 0; o < row.options.length; o += 1) {
      const option = row.options[o];
      const optBlockId = node?.optionBlockIds?.[o] ?? rowBlockId;
      v.checkRequiredText(
        option.label,
        DISCORD_LIMITS.MAX_SELECT_OPTION_LABEL_LEN,
        say("Select option label", "Libellé de l'option de menu"),
        optBlockId,
        triggerLabel,
      );
      v.checkRequiredText(
        option.value,
        DISCORD_LIMITS.MAX_SELECT_OPTION_VALUE_LEN,
        say("Select option value", "Valeur de l'option de menu"),
        optBlockId,
        triggerLabel,
      );
      if (option.value.trim()) {
        if (seenValues.has(option.value)) {
          v.push(
            "error",
            "structure",
            optBlockId,
            triggerLabel,
            say(
              'Select option value "{optionValue}" is duplicated.',
              "La valeur d'option de menu « {optionValue} » est en double.",
              { optionValue: option.value },
            ),
          );
        } else {
          seenValues.add(option.value);
        }
      }
      v.checkOptionalText(
        option.description,
        DISCORD_LIMITS.MAX_SELECT_OPTION_DESCRIPTION_LEN,
        say("Select option description", "Description de l'option de menu"),
        optBlockId,
        triggerLabel,
      );
      if (option.emoji && !isEmojiOrTemplate(option.emoji)) {
        v.push(
          "error",
          "structure",
          optBlockId,
          triggerLabel,
          say(
            '"{emoji}" is not a valid Discord emoji.',
            "« {emoji} » n'est pas un emoji Discord valide.",
            { emoji: option.emoji },
          ),
        );
      }
      if (option.default) {
        defaults += 1;
      }
    }
    if (defaults > max) {
      v.push(
        "error",
        "discord_limit",
        rowBlockId,
        triggerLabel,
        say(
          "More select options are marked default than max choices allow.",
          "Il y a plus d'options présélectionnées que le nombre maximum de choix.",
        ),
      );
    }
  } else if (row.type === "entity_select_menu") {
    if (!isValidComponentId(row.id)) {
      v.push(
        "error",
        "missing_value",
        rowBlockId,
        triggerLabel,
        componentIdProblem(row.id, say("Entity select menu ID", "ID du menu Discord")),
      );
    } else if (seenIds.has(row.id)) {
      v.push(
        "error",
        "structure",
        rowBlockId,
        triggerLabel,
        say(
          'Component ID "{btnId}" is duplicated in this message.',
          "L'ID « {btnId} » est utilisé plusieurs fois dans ce message.",
          { btnId: row.id },
        ),
      );
    } else {
      seenIds.add(row.id);
    }
    v.checkOptionalText(
      row.placeholder,
      DISCORD_LIMITS.MAX_SELECT_PLACEHOLDER_LEN,
      say("Select placeholder", "Indication du menu"),
      rowBlockId,
      triggerLabel,
    );
    const min = row.min_values ?? 1;
    const max = row.max_values ?? 1;
    if (min === 0 || max === 0 || min > max || max > DISCORD_LIMITS.MAX_SELECT_OPTIONS) {
      v.push(
        "error",
        "discord_limit",
        rowBlockId,
        triggerLabel,
        say(
          "Entity select min/max ({min}..{max}) must be within 1..25.",
          "Les choix min et max du menu Discord ({min}..{max}) doivent rester entre 1 et 25.",
          { min, max },
        ),
      );
    }
  }
}

type RichMessage = Extract<Statement, { type: "reply" | "update_message" }>;

/** The components of a message, and what Discord refuses next to layout components. */
function validateComponents(
  v: Validator,
  message: Pick<RichMessage, "content" | "embeds" | "components"> & {
    poll?: PollSpec;
    attachments?: AttachmentSpec[];
  },
  statementNode: StatementNode,
  triggerLabel: string,
): void {
  const { components } = message;
  const { blockId, components: componentNodes } = statementNode;
  if (!components || components.length === 0) {
    return;
  }
  if (isLayout(components)) {
    const layoutBlockId =
      componentNodes?.[components.findIndex(isLayoutComponent)]?.blockId ?? blockId;
    if (message.embeds?.length || message.poll) {
      v.push(
        "error",
        "compatibility",
        layoutBlockId,
        triggerLabel,
        say(
          "Layout blocks (text, section, gallery, separator, container) cannot be in the same message as an embed or a poll: Discord refuses it. Move what the embed says into a container, or remove the layout blocks.",
          "Les blocs de mise en page (texte, section, galerie, séparateur, conteneur) ne peuvent pas être dans le même message qu'un embed ou un sondage : Discord le refuse. Mettez le contenu de l'embed dans un conteneur, ou retirez les blocs de mise en page.",
        ),
      );
    }
    const size = layoutSize({
      content: message.content,
      components,
      files: message.attachments?.length ?? 0,
    });
    if (size.components > DISCORD_LIMITS.MAX_LAYOUT_COMPONENTS) {
      v.push(
        "error",
        "discord_limit",
        layoutBlockId,
        triggerLabel,
        say(
          "Discord allows at most {max} components per message, counting its text, its files, each button and what containers and sections hold ({count}/{max}).",
          "Discord autorise au plus {max} composants par message, en comptant son texte, ses fichiers, chaque bouton et ce que contiennent les conteneurs et les sections ({count}/{max}).",
          { max: DISCORD_LIMITS.MAX_LAYOUT_COMPONENTS, count: size.components },
        ),
      );
    }
    if (size.characters > DISCORD_LIMITS.MAX_LAYOUT_TEXT_LEN) {
      v.push(
        "error",
        "discord_limit",
        layoutBlockId,
        triggerLabel,
        say(
          "The texts of one message can total at most {max} characters ({count}/{max}).",
          "Les textes d'un message font au plus {max} caractères au total ({count}/{max}).",
          { max: DISCORD_LIMITS.MAX_LAYOUT_TEXT_LEN, count: size.characters },
        ),
      );
    }
  } else if (components.length > DISCORD_LIMITS.MAX_COMPONENT_ROWS) {
    const overflowNode = componentNodes?.[DISCORD_LIMITS.MAX_COMPONENT_ROWS];
    v.push(
      "error",
      "discord_limit",
      overflowNode?.blockId ?? blockId,
      triggerLabel,
      say(
        "Discord allows at most {max_component_rows} component rows per message.",
        "Discord accepte au plus {max_component_rows} lignes de boutons et menus par message.",
        { max_component_rows: DISCORD_LIMITS.MAX_COMPONENT_ROWS },
      ),
    );
  }

  const seenIds = new Set<string>();
  components.forEach((component, index) => {
    validateComponent(v, component, componentNodes?.[index], blockId, seenIds, triggerLabel);
  });
}

function validatePoll(
  v: Validator,
  poll: PollSpec | undefined,
  node: StatementNode,
  triggerLabel: string,
): void {
  if (!poll) {
    return;
  }
  const pollBlockId = node.pollBlockId ?? node.blockId;
  v.checkRequiredText(
    poll.question,
    DISCORD_LIMITS.MAX_POLL_QUESTION_LEN,
    say("Poll question", "Question du sondage"),
    pollBlockId,
    triggerLabel,
  );
  if (poll.answers.length === 0 || poll.answers.length > DISCORD_LIMITS.MAX_POLL_ANSWERS) {
    v.push(
      "error",
      "discord_limit",
      pollBlockId,
      triggerLabel,
      say(
        "A poll needs 1 to {max_poll_answers} answers.",
        "Un sondage a besoin de 1 à {max_poll_answers} réponses.",
        { max_poll_answers: DISCORD_LIMITS.MAX_POLL_ANSWERS },
      ),
    );
  }
  if (poll.duration_hours === 0 || poll.duration_hours > DISCORD_LIMITS.MAX_POLL_HOURS) {
    v.push(
      "error",
      "discord_limit",
      pollBlockId,
      triggerLabel,
      say(
        "Poll duration must be 1 to {max_poll_hours} hours.",
        "Un sondage doit durer de 1 à {max_poll_hours} heures.",
        { max_poll_hours: DISCORD_LIMITS.MAX_POLL_HOURS },
      ),
    );
  }
  for (let i = 0; i < poll.answers.length; i += 1) {
    const answer = poll.answers[i];
    const ansBlockId = node.pollAnswerBlockIds?.[i] ?? pollBlockId;
    v.checkRequiredText(
      answer.text,
      DISCORD_LIMITS.MAX_POLL_ANSWER_LEN,
      say("Poll answer", "Réponse du sondage"),
      ansBlockId,
      triggerLabel,
    );
    if (answer.emoji && !isEmojiOrTemplate(answer.emoji)) {
      v.push(
        "error",
        "structure",
        ansBlockId,
        triggerLabel,
        say(
          '"{emoji}" is not a valid Discord emoji.',
          "« {emoji} » n'est pas un emoji Discord valide.",
          { emoji: answer.emoji },
        ),
      );
    }
  }
}

/** The images of the Cloud are files of the message, next to those it attaches. */
function validateCloudFiles(
  v: Validator,
  stmt: { attachments?: AttachmentSpec[]; embeds?: Embed[]; components?: ComponentRow[] },
  node: StatementNode,
  triggerLabel: string,
): void {
  const shown = messageMediaIds(stmt).size;
  if (shown > 0 && shown + (stmt.attachments?.length ?? 0) > DISCORD_LIMITS.MAX_ATTACHMENTS) {
    v.push(
      "error",
      "discord_limit",
      node.blockId,
      triggerLabel,
      say(
        "A message can have at most {max_attachments} files, the images of your Cloud included.",
        "Un message peut avoir au plus {max_attachments} fichiers, images de votre Cloud comprises.",
        { max_attachments: DISCORD_LIMITS.MAX_ATTACHMENTS },
      ),
    );
  }
}

function validateAttachments(
  v: Validator,
  stmt: { attachments?: AttachmentSpec[]; embeds?: Embed[]; components?: ComponentRow[] },
  node: StatementNode,
  trigger: Trigger | null,
  triggerLabel: string,
): void {
  const attachments = stmt.attachments ?? [];
  if (attachments.length > DISCORD_LIMITS.MAX_ATTACHMENTS) {
    v.push(
      "error",
      "discord_limit",
      node.attachmentBlockIds?.[DISCORD_LIMITS.MAX_ATTACHMENTS] ?? node.blockId,
      triggerLabel,
      say(
        "A message can have at most {max_attachments} attachments.",
        "Un message peut avoir au plus {max_attachments} fichiers.",
        { max_attachments: DISCORD_LIMITS.MAX_ATTACHMENTS },
      ),
    );
  }
  if (attachments.length <= DISCORD_LIMITS.MAX_ATTACHMENTS) {
    validateCloudFiles(v, stmt, node, triggerLabel);
  }
  let canvases = 0;
  let embedded = 0;
  for (let i = 0; i < attachments.length; i += 1) {
    const att = attachments[i];
    const attBlockId = node.attachmentBlockIds?.[i] ?? node.blockId;
    if (att.canvas) {
      canvases += 1;
      embedded += Number(att.canvas.in_embed);
      if (canvases > MAX_MESSAGE_CANVASES) {
        v.push(
          "error",
          "structure",
          attBlockId,
          triggerLabel,
          say(
            "A message can have at most {max_message_canvases} images.",
            "Un message peut avoir au plus {max_message_canvases} images.",
            { max_message_canvases: MAX_MESSAGE_CANVASES },
          ),
        );
      }
      if (att.canvas.in_embed && (embedded > 1 || !stmt.embeds?.length)) {
        v.push(
          "error",
          "structure",
          attBlockId,
          triggerLabel,
          embedded > 1
            ? say(
                "Only one image can be shown in the embed.",
                "Une seule image peut être affichée dans l'embed.",
              )
            : say(
                "To show this image in the embed, add an embed to the message.",
                "Pour afficher cette image dans l'embed, ajoutez un embed au message.",
              ),
        );
      }
      for (const [name, expr] of Object.entries(att.canvas.args)) {
        const argNode = node.attachmentArgs?.[i]?.[name];
        validateExpr(v, expr, argNode, trigger, triggerLabel, 0, attBlockId);
      }
      continue;
    }
    const trimmed = att.filename.trim();
    if (
      !trimmed ||
      charLen(trimmed) > DISCORD_LIMITS.MAX_ATTACHMENT_FILENAME_LEN ||
      trimmed.includes("/") ||
      trimmed.includes("\\") ||
      trimmed.includes("..")
    ) {
      v.push(
        "error",
        "structure",
        attBlockId,
        triggerLabel,
        say(
          '"{filename}" is not a valid attachment filename.',
          "« {filename} » n'est pas un nom de fichier valide.",
          { filename: att.filename },
        ),
      );
    }
    v.checkRequiredText(
      att.content,
      DISCORD_LIMITS.MAX_ATTACHMENT_CONTENT_LEN,
      say("Attachment content", "Contenu du fichier"),
      attBlockId,
      triggerLabel,
    );
  }
}

function validateModalInputs(
  v: Validator,
  inputs: ModalInputSpec[],
  node: StatementNode,
  triggerLabel: string,
): void {
  if (inputs.length === 0 || inputs.length > DISCORD_LIMITS.MAX_MODAL_INPUTS) {
    v.push(
      "error",
      "discord_limit",
      node.modalInputBlockIds?.[DISCORD_LIMITS.MAX_MODAL_INPUTS] ?? node.blockId,
      triggerLabel,
      say(
        "A modal needs 1 to {max_modal_inputs} text inputs.",
        "Un formulaire a besoin de 1 à {max_modal_inputs} champs.",
        { max_modal_inputs: DISCORD_LIMITS.MAX_MODAL_INPUTS },
      ),
    );
  }
  const seen = new Set<string>();
  for (let i = 0; i < inputs.length; i += 1) {
    const input = inputs[i];
    const inputBlockId = node.modalInputBlockIds?.[i] ?? node.blockId;
    if (!isValidComponentId(input.id)) {
      v.push(
        "error",
        "missing_value",
        inputBlockId,
        triggerLabel,
        componentIdProblem(input.id, say("Modal input ID", "ID du champ de formulaire")),
      );
    } else if (seen.has(input.id)) {
      v.push(
        "error",
        "structure",
        inputBlockId,
        triggerLabel,
        say(
          'Modal input ID "{inputId}" is duplicated in this modal.',
          "L'ID de champ « {inputId} » est en double dans ce formulaire.",
          { inputId: input.id },
        ),
      );
    } else {
      seen.add(input.id);
    }
    v.checkRequiredText(
      input.label,
      DISCORD_LIMITS.MAX_MODAL_LABEL_LEN,
      say("Modal input label", "Libellé du champ de formulaire"),
      inputBlockId,
      triggerLabel,
    );
    v.checkOptionalText(
      input.placeholder,
      DISCORD_LIMITS.MAX_MODAL_PLACEHOLDER_LEN,
      say("Modal input placeholder", "Indication du champ de formulaire"),
      inputBlockId,
      triggerLabel,
    );
    v.checkOptionalText(
      input.value,
      DISCORD_LIMITS.MAX_MODAL_VALUE_LEN,
      say("Modal input value", "Valeur du champ de formulaire"),
      inputBlockId,
      triggerLabel,
    );
    const min = input.min_length ?? 0;
    const max = input.max_length ?? DISCORD_LIMITS.MAX_MODAL_VALUE_LEN;
    if (
      !Number.isInteger(min) ||
      !Number.isInteger(max) ||
      min < 0 ||
      max < 1 ||
      max > DISCORD_LIMITS.MAX_MODAL_VALUE_LEN ||
      min > max
    ) {
      v.push(
        "error",
        "discord_limit",
        inputBlockId,
        triggerLabel,
        say(
          "The length of a form field goes from 0 to {max} characters, the smallest first.",
          "La longueur d'un champ de formulaire va de 0 à {max} caractères, la plus petite d'abord.",
          { max: DISCORD_LIMITS.MAX_MODAL_VALUE_LEN },
        ),
      );
    }
  }
}

function validateExpr(
  v: Validator,
  expr: Expr,
  node: ExprNode | undefined,
  trigger: Trigger | null,
  triggerLabel: string,
  depth: number,
  fallbackBlockId: string,
  callBlockId?: string,
): void {
  const blockId = callBlockId ?? node?.blockId ?? fallbackBlockId;
  const checkIntrinsic = !callBlockId;
  if (depth > DISCORD_LIMITS.MAX_EXPR_DEPTH) {
    if (checkIntrinsic) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          "Values can be nested at most {max_expr_depth} times.",
          "Les valeurs peuvent être imbriquées au plus {max_expr_depth} fois.",
          { max_expr_depth: DISCORD_LIMITS.MAX_EXPR_DEPTH },
        ),
      );
    }
    return;
  }

  switch (expr.type) {
    case "null":
    case "empty_list":
    case "empty_object":
      return;
    case "mention":
      validateExpr(
        v,
        expr.id,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "message_link":
      for (const [index, value] of [expr.guild_id, expr.channel_id, expr.message_id].entries()) {
        validateExpr(
          v,
          value,
          node?.children[index],
          trigger,
          triggerLabel,
          depth + 1,
          blockId,
          callBlockId,
        );
      }
      return;
    case "text":
      if (checkIntrinsic && charLen(expr.value) > DISCORD_LIMITS.MAX_MESSAGE_LEN) {
        v.push(
          "error",
          "discord_limit",
          blockId,
          triggerLabel,
          say(
            "Text exceeds {max_message_len} characters.",
            "Le texte dépasse {max_message_len} caractères.",
            { max_message_len: DISCORD_LIMITS.MAX_MESSAGE_LEN },
          ),
        );
      }
      return;
    case "variable":
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            'Saved {scope} variables cannot be used with "{triggerLabel}".',
            "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
            { scope: scopeWord(expr.scope), triggerLabel },
          ),
        );
      }
      if (checkIntrinsic && !isValidVariableName(expr.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          say(
            'Variable "{exprName}" must be 1–32 lowercase letters, digits, or "_".',
            "La variable « {exprName} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
            { exprName: expr.name },
          ),
        );
      }
      return;
    case "variable_keys":
      if (expr.scope === "local") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Listing variable keys needs a persistent variable scope.",
            "Lister des variables demande une portée enregistrée.",
          ),
        );
      }
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            'Saved {scope} variables cannot be used with "{triggerLabel}".',
            "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
            { scope: scopeWord(expr.scope), triggerLabel },
          ),
        );
      }
      if (checkIntrinsic && !/^[a-z0-9_]{0,32}$/.test(expr.prefix)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          say(
            'Variable key prefix "{prefix}" must use up to 32 lowercase letters, digits, or "_".',
            "Le préfixe de variables « {prefix} » doit faire au plus 32 lettres minuscules, chiffres ou « _ ».",
            { prefix: expr.prefix },
          ),
        );
      }
      return;
    case "stored_variable":
      if (expr.scope === "local") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Reading a computed stored value needs a persistent variable scope.",
            "Lire une variable nommée demande une portée enregistrée.",
          ),
        );
      }
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            'Saved {scope} variables cannot be used with "{triggerLabel}".',
            "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
            { scope: scopeWord(expr.scope), triggerLabel },
          ),
        );
      }
      validateExpr(
        v,
        expr.name,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "score":
      if (expr.scope === "local") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Scores need a persistent variable scope.",
            "Les scores demandent une portée enregistrée.",
          ),
        );
      }
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            'Saved {scope} variables cannot be used with "{triggerLabel}".',
            "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
            { scope: scopeWord(expr.scope), triggerLabel },
          ),
        );
      }
      if (checkIntrinsic && !isValidVariableName(expr.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          say(
            "Scoreboard name must be a valid variable name.",
            "Le nom du classement doit être un nom de variable valide.",
          ),
        );
      }
      validateExpr(
        v,
        expr.participant,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "warning_count":
    case "warnings":
      checkWarnedMember(v, expr.member_id, trigger, blockId, triggerLabel, checkIntrinsic);
      return;
    case "scoreboard":
      if (expr.scope === "local") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Scoreboards need a persistent variable scope.",
            "Les classements demandent une portée enregistrée.",
          ),
        );
      }
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            'Saved {scope} variables cannot be used with "{triggerLabel}".',
            "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
            { scope: scopeWord(expr.scope), triggerLabel },
          ),
        );
      }
      if (
        checkIntrinsic &&
        (!isValidVariableName(expr.name) || expr.limit < 1 || expr.limit > 100)
      ) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          say(
            "A scoreboard needs a valid name and a limit from 1 to 100.",
            "Un classement a besoin d'un nom valide et d'une limite de 1 à 100.",
          ),
        );
      }
      return;
    case "option":
      if (trigger) {
        if (!COMMAND_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Command option values can only be read inside slash commands.",
              "Les valeurs d'options ne se lisent que dans une commande slash.",
            ),
          );
        } else if (v.options && !v.options.some((opt) => opt.name === expr.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'This command has no option named "{exprName}".',
              "Cette commande n'a pas d'option nommée « {exprName} ».",
              { exprName: expr.name },
            ),
          );
        }
      }
      return;
    case "selected":
      if (trigger && trigger.type !== "select_menu") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Selected menu value can only be used inside a select menu trigger.",
            "La valeur choisie n'est utilisable que dans un déclencheur de menu de choix.",
          ),
        );
      }
      return;
    case "modal_field":
      if (trigger && trigger.type !== "modal_submit") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Modal input values can only be read inside a modal submit trigger.",
            "Les champs de formulaire ne se lisent que dans un déclencheur d'envoi de formulaire.",
          ),
        );
      } else if (checkIntrinsic && !isValidComponentId(expr.id)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          componentIdProblem(expr.id, say("Modal field ID", "ID du champ de formulaire")),
        );
      }
      return;
    case "target":
      if (trigger && trigger.type !== "user_command" && trigger.type !== "message_command") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Right-clicked target values can only be used in user/message menu triggers.",
            "Les valeurs de la cible ne sont utilisables que dans un déclencheur de menu de membre ou de message.",
          ),
        );
      }
      return;
    case "rss_field":
      if (trigger && trigger.type !== "rss_item")
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Use RSS item fields inside a new RSS item trigger.",
            "Utilisez les champs d'article RSS sous un déclencheur de nouvel article RSS.",
          ),
        );
      return;
    case "xml_parse":
    case "xml_stringify":
    case "rss_parse":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "custom_event_payload":
      if (trigger && trigger.type !== "custom_event" && trigger.type !== "rss_item") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Custom event payload values can only be read inside a custom event trigger.",
            "Les données d'un événement personnalisé ne se lisent que dans un déclencheur d'événement personnalisé.",
          ),
        );
      }
      validateExpr(
        v,
        expr.path,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "webhook_payload":
      if (trigger && trigger.type !== "webhook_received") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Webhook payload values can only be read inside an incoming webhook trigger.",
            "Les données d'un webhook ne se lisent que dans un déclencheur de webhook reçu.",
          ),
        );
      }
      validateExpr(
        v,
        expr.path,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "webhook_header":
      if (trigger && trigger.type !== "webhook_received") {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Webhook header values can only be read inside an incoming webhook trigger.",
            "Les en-têtes d'un webhook ne se lisent que dans un déclencheur de webhook reçu.",
          ),
        );
      }
      validateExpr(
        v,
        expr.name,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "has_role":
      if (trigger && (NO_MEMBER_TRIGGERS.has(trigger.type) || trigger.type === "reaction_remove")) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            'Role check cannot be used with "{triggerLabel}".',
            "La vérification de rôle n'est pas utilisable avec « {triggerLabel} ».",
            { triggerLabel },
          ),
        );
      } else if (checkIntrinsic && !isValidSnowflakeId(expr.role_id)) {
        v.push(
          "error",
          "id",
          blockId,
          triggerLabel,
          say(
            '"{role_id}" is not a valid Discord role ID (17–20 digits).',
            "« {role_id} » n'est pas un ID de rôle Discord valide (17 à 20 chiffres).",
            { role_id: expr.role_id },
          ),
        );
      }
      return;
    case "has_any_role":
    case "has_all_roles":
      validateExpr(
        v,
        expr.roles,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      if (trigger && (NO_MEMBER_TRIGGERS.has(trigger.type) || trigger.type === "reaction_remove")) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            'Role check cannot be used with "{triggerLabel}".',
            "La vérification de rôle n'est pas utilisable avec « {triggerLabel} ».",
            { triggerLabel },
          ),
        );
      }
      return;
    case "has_permission":
      if (trigger && trigger.type !== "autocomplete" && !INTERACTION_TRIGGERS.has(trigger.type)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            'Permission check cannot be used with "{triggerLabel}" (only commands, buttons, menus, and modals include permissions).',
            "La vérification de permission n'est pas utilisable avec « {triggerLabel} » (seuls les commandes, boutons, menus et formulaires donnent les permissions).",
            { triggerLabel },
          ),
        );
      }
      return;
    case "random":
      validateExpr(
        v,
        expr.min,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.max,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "math":
    case "compare":
    case "and":
    case "or":
    case "xor":
      validateExpr(
        v,
        expr.left,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.right,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "not":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "text_op":
    case "text_hash":
    case "url_part":
    case "text_encode":
    case "text_decode":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "text_replace_many":
      validateExpr(
        v,
        expr.text,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      expr.replacements.forEach(({ from, to }, index) => {
        for (const [slot, part] of [from, to].entries()) {
          validateExpr(
            v,
            part,
            node?.children[1 + 2 * index + slot],
            trigger,
            triggerLabel,
            depth + 1,
            blockId,
            callBlockId,
          );
        }
      });
      return;
    case "text_hmac":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.key,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "url_parameter":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.name,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "text_between":
      validateExpr(
        v,
        expr.text,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.start,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.end,
        node?.children[2],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "number_base":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.from,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.to,
        node?.children[2],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "text_replace":
      validateExpr(
        v,
        expr.text,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.from,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.to,
        node?.children[2],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "random_choice": {
      if (!checkIntrinsic) {
        return;
      }
      if (charLen(expr.items) > DISCORD_LIMITS.MAX_MESSAGE_LEN) {
        v.push(
          "error",
          "discord_limit",
          blockId,
          triggerLabel,
          say(
            "Random choices list exceeds {max_message_len} characters.",
            "La liste de choix au hasard dépasse {max_message_len} caractères.",
            { max_message_len: DISCORD_LIMITS.MAX_MESSAGE_LEN },
          ),
        );
      } else {
        const items = expr.items
          .split(",")
          .map((item) => item.trim())
          .filter((item) => item.length > 0);
        if (items.length === 0 || items.length > DISCORD_LIMITS.MAX_RANDOM_CHOICE_ITEMS) {
          v.push(
            "error",
            items.length === 0 ? "missing_value" : "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Random choice needs 1 to {max_random_choice_items} comma-separated items.",
              "Le choix au hasard a besoin de 1 à {max_random_choice_items} éléments séparés par des virgules.",
              { max_random_choice_items: DISCORD_LIMITS.MAX_RANDOM_CHOICE_ITEMS },
            ),
          );
        }
      }
      return;
    }
    case "random_choice_weighted":
      validateExpr(
        v,
        expr.items,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.weights,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "discord_timestamp":
      validateExpr(
        v,
        expr.offset_seconds,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "date_now":
      return;
    case "date_parse_iso":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "date_add":
      validateExpr(
        v,
        expr.timestamp,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.amount,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "date_difference":
      validateExpr(
        v,
        expr.from,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.to,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "date_from_parts":
      for (const [index, child] of [
        expr.year,
        expr.month,
        expr.day,
        expr.hour,
        expr.minute,
        expr.second,
      ].entries()) {
        validateExpr(
          v,
          child,
          node?.children[index],
          trigger,
          triggerLabel,
          depth + 1,
          blockId,
          callBlockId,
        );
      }
      return;
    case "date_from_parts_timezone":
      for (const [index, child] of [
        expr.year,
        expr.month,
        expr.day,
        expr.hour,
        expr.minute,
        expr.second,
        expr.timezone,
      ].entries()) {
        validateExpr(
          v,
          child,
          node?.children[index],
          trigger,
          triggerLabel,
          depth + 1,
          blockId,
          callBlockId,
        );
      }
      return;
    case "date_part":
    case "date_format":
    case "discord_timestamp_at":
      validateExpr(
        v,
        expr.timestamp,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "date_part_timezone":
      validateExpr(
        v,
        expr.timestamp,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.timezone,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "date_format_offset":
      validateExpr(
        v,
        expr.timestamp,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.offset_minutes,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "date_format_timezone":
      validateExpr(
        v,
        expr.timestamp,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.timezone,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "date_boundary_timezone":
      validateExpr(
        v,
        expr.timestamp,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.timezone,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "ternary":
      validateExpr(
        v,
        expr.condition,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.when_true,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.when_false,
        node?.children[2],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "var_exists":
      if (trigger && expr.scope !== "local" && TIMER_TRIGGERS.has(trigger.type)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          say(
            "Saved member/server variables cannot be used with a schedule trigger.",
            "Les variables enregistrées d'un membre ou d'un serveur ne sont pas utilisables avec un déclencheur programmé.",
          ),
        );
      }
      if (checkIntrinsic && !isValidVariableName(expr.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          say(
            'Variable "{exprName}" must be 1–32 lowercase letters, digits, or "_".',
            "La variable « {exprName} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
            { exprName: expr.name },
          ),
        );
      }
      return;
    case "is_empty":
    case "is_defined":
    case "is_discord_id":
    case "is_email":
    case "is_url":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "text_concat":
      validateExpr(
        v,
        expr.left,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.right,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "coalesce":
      validateExpr(
        v,
        expr.value,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.fallback,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "list_concat":
      validateExpr(
        v,
        expr.left,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.right,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "list_count_value":
      validateExpr(
        v,
        expr.list,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      validateExpr(
        v,
        expr.item,
        node?.children[1],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      return;
    case "list_length":
    case "list_get":
    case "list_contains":
    case "list_append":
    case "list_remove": {
      if (checkIntrinsic && (!expr.separator || charLen(expr.separator) > 16)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          say(
            "List separator must be 1 to 16 characters.",
            "Le séparateur de liste doit faire 1 à 16 caractères.",
          ),
        );
      }
      validateExpr(
        v,
        expr.list,
        node?.children[0],
        trigger,
        triggerLabel,
        depth + 1,
        blockId,
        callBlockId,
      );
      if (expr.type === "list_get") {
        validateExpr(
          v,
          expr.index,
          node?.children[1],
          trigger,
          triggerLabel,
          depth + 1,
          blockId,
          callBlockId,
        );
      } else if (expr.type !== "list_length") {
        validateExpr(
          v,
          expr.item,
          node?.children[1],
          trigger,
          triggerLabel,
          depth + 1,
          blockId,
          callBlockId,
        );
      }
      return;
    }
    case "number":
    case "boolean":
      return;
  }
}

interface SubflowEntry {
  subflow: Subflow;
  node: SubflowNode;
}

interface HandlerWalkState {
  steps: number;
  loopDepth: number;
  canShowModal: boolean;
  subflowStack: string[];
  feedUrls: Set<string>;
  customEventNames: Set<string>;
  callBlockId?: string;
}

/** Warnings are kept by server, for the members that the event names. */
function checkWarnedMember(
  v: Validator,
  memberId: string,
  trigger: Trigger | null,
  blockId: string,
  triggerLabel: string,
  checkIntrinsic: boolean,
): void {
  if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      say(
        'Warnings exist only on a server: they cannot be used with "{trigger}".',
        "Les avertissements n'existent que sur un serveur : ils ne peuvent pas servir avec « {trigger} ».",
        { trigger: triggerLabel },
      ),
    );
  }
  if (checkIntrinsic) {
    v.checkIdOrTemplate(memberId, say("Member ID", "ID du membre"), blockId, triggerLabel);
  }
}

/** Buttons that Disblock answers itself need a person to answer, and their interaction. */
function requireInteraction(
  v: Validator,
  trigger: Trigger | null,
  blockId: string,
  triggerLabel: string,
  action: string,
): void {
  if (trigger && !INTERACTION_TRIGGERS.has(trigger.type)) {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      say(
        "{action} only works after a command, a button, a menu or a form.",
        "{action} ne fonctionne qu'après une commande, un bouton, un menu ou un formulaire.",
        { action },
      ),
    );
  }
}

function validateStatementList(
  v: Validator,
  statements: Statement[],
  nodes: StatementNode[],
  trigger: Trigger | null,
  triggerLabel: string,
  nesting: number,
  state: HandlerWalkState,
  subflows: Map<string, SubflowEntry>,
): void {
  const checkIntrinsic = !state.callBlockId;
  for (let i = 0; i < statements.length; i += 1) {
    const stmt = statements[i];
    const node = nodes[i] ?? { blockId: "" };
    const blockId = state.callBlockId ?? node.blockId;

    state.steps += 1;
    if (state.steps > DISCORD_LIMITS.MAX_STEPS) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        say(
          "A trigger can have at most {max_steps} steps.",
          "Un déclencheur peut avoir au plus {max_steps} étapes.",
          { max_steps: DISCORD_LIMITS.MAX_STEPS },
        ),
      );
    }

    if (trigger?.type === "autocomplete" && !isAllowedInSuggestions(stmt)) {
      v.push(
        "error",
        "compatibility",
        blockId,
        triggerLabel,
        say(
          "Suggestions are computed at each keystroke: use only logic, values and local variables here. Saved variables can be read, not changed.",
          "Les suggestions sont calculées à chaque frappe : n'utilisez ici que de la logique, des valeurs et des variables locales. Les variables enregistrées peuvent être lues, pas modifiées.",
        ),
      );
      continue;
    }

    switch (stmt.type) {
      case "emit_custom_event":
        if (checkIntrinsic && !isValidDiscordName(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Custom event name "{stmtName}" must be 1–32 lowercase letters, digits, "-" or "_".',
              "Le nom d'événement personnalisé « {stmtName} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
              { stmtName: stmt.name },
            ),
          );
        } else if (checkIntrinsic && !state.customEventNames.has(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'No custom event named "{stmtName}" is defined.',
              "Aucun événement personnalisé nommé « {stmtName} » n'est défini.",
              { stmtName: stmt.name },
            ),
          );
        }
        validateExpr(
          v,
          stmt.payload,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        break;
      case "reply": {
        if (
          trigger &&
          trigger.type !== "on_error" &&
          !INTERACTION_TRIGGERS.has(trigger.type) &&
          !MESSAGE_TRIGGERS.has(trigger.type)
        ) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Reply cannot be used with "{triggerLabel}".',
              "Répondre n'est pas possible avec « {triggerLabel} ».",
              { triggerLabel },
            ),
          );
        }
        state.canShowModal = false;
        if (!checkIntrinsic) {
          break;
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          say("Message content", "Contenu du message"),
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateComponents(v, stmt, node, triggerLabel);
        validatePoll(v, stmt.poll, node, triggerLabel);
        validateAttachments(v, stmt, node, trigger, triggerLabel);
        if (
          !stmt.content.trim() &&
          !stmt.embeds?.length &&
          !stmt.poll &&
          !stmt.attachments?.length &&
          !isLayout(stmt.components)
        ) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Reply needs text, an embed, a poll, or an attachment.",
              "La réponse a besoin d'un texte, d'un embed, d'un sondage ou d'un fichier.",
            ),
          );
        }
        break;
      }
      case "send_message": {
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        if (stmt.reply_to_message_id?.trim()) {
          v.checkIdOrTemplate(
            stmt.reply_to_message_id,
            say("Reply-to message ID", "ID du message auquel répondre"),
            blockId,
            triggerLabel,
          );
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          say("Message content", "Contenu du message"),
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateComponents(v, stmt, node, triggerLabel);
        validatePoll(v, stmt.poll, node, triggerLabel);
        validateAttachments(v, stmt, node, trigger, triggerLabel);
        if (
          !stmt.content.trim() &&
          !stmt.embeds?.length &&
          !stmt.poll &&
          !stmt.attachments?.length &&
          !isLayout(stmt.components)
        ) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Message needs text, an embed, a poll, or an attachment.",
              "Le message a besoin d'un texte, d'un embed, d'un sondage ou d'un fichier.",
            ),
          );
        }
        break;
      }
      case "followup_interaction": {
        if (trigger && !INTERACTION_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Interaction follow-up cannot be used with "{triggerLabel}".',
              "Envoyer une réponse de plus n'est pas possible avec « {triggerLabel} ».",
              { triggerLabel },
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          say("Follow-up content", "Contenu de la réponse de plus"),
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateComponents(v, stmt, node, triggerLabel);
        validatePoll(v, stmt.poll, node, triggerLabel);
        validateAttachments(v, stmt, node, trigger, triggerLabel);
        if (
          !stmt.content.trim() &&
          !stmt.embeds?.length &&
          !stmt.poll &&
          !stmt.attachments?.length &&
          !isLayout(stmt.components)
        ) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Interaction follow-up needs text, an embed, a poll, or an attachment.",
              "La réponse de plus a besoin d'un texte, d'un embed, d'un sondage ou d'un fichier.",
            ),
          );
        }
        state.canShowModal = false;
        break;
      }
      case "transfer_message": {
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.source_channel_id,
          say("Source channel ID", "ID du salon d'origine"),
          blockId,
          triggerLabel,
        );
        v.checkIdOrTemplate(
          stmt.message_id,
          say("Message ID", "ID du message"),
          blockId,
          triggerLabel,
        );
        v.checkIdOrTemplate(
          stmt.destination_channel_id,
          say("Destination channel ID", "ID du salon de destination"),
          blockId,
          triggerLabel,
        );
        break;
      }
      case "send_temporary_message": {
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          say("Temporary message content", "Contenu du message temporaire"),
          blockId,
          triggerLabel,
        );
        if (
          !Number.isInteger(stmt.delete_after_seconds) ||
          stmt.delete_after_seconds < 1 ||
          stmt.delete_after_seconds > DISCORD_LIMITS.MAX_TEMPORARY_MESSAGE_SECONDS
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Temporary message deletion must be between 1 and {max, number} seconds.",
              "Un message temporaire doit être supprimé après 1 à {max, number} secondes.",
              { max: DISCORD_LIMITS.MAX_TEMPORARY_MESSAGE_SECONDS },
            ),
          );
        }
        break;
      }
      case "update_message":
      case "edit_message": {
        if (stmt.type === "update_message") {
          if (trigger && trigger.type !== "button_click" && trigger.type !== "select_menu") {
            v.push(
              "error",
              "compatibility",
              blockId,
              triggerLabel,
              say(
                "Update clicked message only works in button or select menu triggers.",
                "Changer le message cliqué ne marche que dans un déclencheur de bouton ou de menu de choix.",
              ),
            );
          }
          state.canShowModal = false;
        }
        if (!checkIntrinsic) {
          break;
        }
        if (stmt.type === "edit_message") {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Channel ID", "ID du salon"),
            blockId,
            triggerLabel,
          );
          v.checkIdOrTemplate(
            stmt.message_id,
            say("Message ID", "ID du message"),
            blockId,
            triggerLabel,
          );
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          say("Message content", "Contenu du message"),
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateComponents(v, stmt, node, triggerLabel);
        validateCloudFiles(v, stmt, node, triggerLabel);
        if (!stmt.content.trim() && !stmt.embeds?.length && !stmt.components?.length) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Message update needs text, an embed, or a component.",
              "Le message modifié a besoin d'un texte, d'un embed, d'un bouton ou d'un menu.",
            ),
          );
        }
        break;
      }
      case "edit_original_interaction_response":
      case "delete_original_interaction_response": {
        if (trigger && !INTERACTION_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Original interaction responses can only be managed from an interaction, not "{triggerLabel}".',
              "La première réponse ne se gère que depuis une interaction, pas depuis « {triggerLabel} ».",
              { triggerLabel },
            ),
          );
        }
        state.canShowModal = false;
        if (checkIntrinsic && stmt.type === "edit_original_interaction_response") {
          v.checkOptionalText(
            stmt.content,
            DISCORD_LIMITS.MAX_MESSAGE_LEN,
            say("Original interaction response content", "Contenu de la première réponse"),
            blockId,
            triggerLabel,
          );
          validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
          validateComponents(v, stmt, node, triggerLabel);
          validateCloudFiles(v, stmt, node, triggerLabel);
          if (!stmt.content.trim() && !stmt.embeds?.length && !stmt.components?.length) {
            v.push(
              "error",
              "missing_value",
              blockId,
              triggerLabel,
              say(
                "Original interaction response needs text, an embed, or a component.",
                "La première réponse a besoin d'un texte, d'un embed, d'un bouton ou d'un menu.",
              ),
            );
          }
        }
        break;
      }
      case "defer_interaction":
        if (trigger && !INTERACTION_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Defer interaction can only be used with an interaction trigger.",
              "Afficher « réfléchit… » n'est possible qu'avec un déclencheur d'interaction.",
            ),
          );
        } else if (!state.canShowModal) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Defer interaction must happen before replying, updating, opening a modal, or waiting.",
              "Afficher « réfléchit… » doit venir avant de répondre, de modifier, d'ouvrir un formulaire ou d'attendre.",
            ),
          );
        }
        state.canShowModal = false;
        break;
      case "show_modal": {
        if (
          trigger &&
          (!INTERACTION_TRIGGERS.has(trigger.type) || trigger.type === "modal_submit")
        ) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Opening a modal cannot be used with "{triggerLabel}".',
              "Ouvrir un formulaire n'est pas possible avec « {triggerLabel} ».",
              { triggerLabel },
            ),
          );
        } else if (!state.canShowModal) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Opening a modal must happen before replying, updating, or waiting.",
              "Ouvrir un formulaire doit venir avant de répondre, de modifier ou d'attendre.",
            ),
          );
        }
        state.canShowModal = false;
        if (!checkIntrinsic) {
          break;
        }
        if (!isValidComponentId(stmt.id)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            componentIdProblem(stmt.id, say("Modal ID", "ID du formulaire")),
          );
        }
        v.checkRequiredText(
          stmt.title,
          DISCORD_LIMITS.MAX_MODAL_TITLE_LEN,
          say("Modal title", "Titre du formulaire"),
          blockId,
          triggerLabel,
        );
        validateModalInputs(v, stmt.inputs, node, triggerLabel);
        break;
      }
      case "create_thread_from_message":
        if (trigger && !MESSAGE_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Create thread from message cannot be used with "{triggerLabel}".',
              "Ouvrir un fil sur le message n'est pas possible avec « {triggerLabel} ».",
              { triggerLabel },
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_THREAD_NAME_LEN,
          say("Thread name", "Nom du fil"),
          blockId,
          triggerLabel,
        );
        if (
          stmt.auto_archive_minutes !== undefined &&
          !VALID_ARCHIVE_MINUTES.has(stmt.auto_archive_minutes)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Auto-archive duration must be 1h, 24h, 3 days, or 1 week.",
              "L'archivage automatique doit être de 1 h, 24 h, 3 jours ou 1 semaine.",
            ),
          );
        }
        break;
      case "create_thread":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_THREAD_NAME_LEN,
          say("Thread name", "Nom du fil"),
          blockId,
          triggerLabel,
        );
        if (
          stmt.auto_archive_minutes !== undefined &&
          !VALID_ARCHIVE_MINUTES.has(stmt.auto_archive_minutes)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Auto-archive duration must be 1h, 24h, 3 days, or 1 week.",
              "L'archivage automatique doit être de 1 h, 24 h, 3 jours ou 1 semaine.",
            ),
          );
        }
        break;
      case "create_forum_post":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Forum channel ID", "ID du salon de forum"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.title,
          DISCORD_LIMITS.MAX_THREAD_NAME_LEN,
          say("Forum post title", "Titre du post de forum"),
          blockId,
          triggerLabel,
        );
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          say("Forum post content", "Contenu du post de forum"),
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateCloudFiles(v, stmt, node, triggerLabel);
        if (!stmt.content.trim() && !stmt.embeds?.length) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Forum post needs starter text or an embed.",
              "Le post de forum a besoin d'un premier texte ou d'un embed.",
            ),
          );
        }
        break;
      case "join_thread":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.thread_id, say("Thread ID", "ID du fil"), blockId, triggerLabel);
        }
        break;
      case "create_temporary_voice":
        if (trigger && trigger.type !== "voice_join") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Create temporary voice channel only works under "when a member joins voice channel".',
              "« Créer un salon vocal temporaire » ne fonctionne que sous « quand un membre rejoint le salon vocal ».",
            ),
          );
        } else if (trigger && !trigger.channel_id) {
          v.push(
            "warning",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Choose a channel in the trigger: without one, every member who connects to voice is moved out of the channel they joined.",
              "Choisissez un salon dans le déclencheur : sans salon, tout membre qui se connecte en vocal est déplacé hors du salon qu'il a rejoint.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_CHANNEL_NAME_LEN,
          say("Channel name", "Nom du salon"),
          blockId,
          triggerLabel,
        );
        if (stmt.category_id) {
          v.checkIdOrTemplate(
            stmt.category_id,
            say("Category ID", "ID de la catégorie"),
            blockId,
            triggerLabel,
          );
        }
        if (
          stmt.user_limit !== undefined &&
          (stmt.user_limit < 1 || stmt.user_limit > DISCORD_LIMITS.MAX_VOICE_USER_LIMIT)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Voice channel limit must be between 0 and {max} members.",
              "La limite d'un salon vocal doit être entre 0 et {max} membres.",
              { max: DISCORD_LIMITS.MAX_VOICE_USER_LIMIT },
            ),
          );
        }
        break;
      case "create_channel":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Create channel requires a server trigger and cannot run on a schedule.",
              "Créer un salon demande un déclencheur de serveur et ne peut pas être programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_CHANNEL_NAME_LEN,
          say("Channel name", "Nom du salon"),
          blockId,
          triggerLabel,
        );
        if (stmt.category_id) {
          v.checkIdOrTemplate(
            stmt.category_id,
            say("Category ID", "ID de la catégorie"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.topic) {
          v.checkOptionalText(
            stmt.topic,
            DISCORD_LIMITS.MAX_CHANNEL_TOPIC_LEN,
            say("Channel topic", "Sujet du salon"),
            blockId,
            triggerLabel,
          );
        }
        if (
          stmt.slowmode_seconds !== undefined &&
          (stmt.slowmode_seconds < 0 || stmt.slowmode_seconds > DISCORD_LIMITS.MAX_SLOWMODE_SECONDS)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Slowmode delay must be between 0 and {max_slowmode_seconds} seconds.",
              "Le mode lent doit être compris entre 0 et {max_slowmode_seconds} secondes.",
              { max_slowmode_seconds: DISCORD_LIMITS.MAX_SLOWMODE_SECONDS },
            ),
          );
        }
        break;
      case "delete_channel":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "set_channel_permission":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Channel ID", "ID du salon"),
            blockId,
            triggerLabel,
          );
          v.checkIdOrTemplate(
            stmt.target_id,
            say("Target ID", "ID de la cible"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_thread":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.thread_id, say("Thread ID", "ID du fil"), blockId, triggerLabel);
        if (stmt.name) {
          v.checkOptionalText(
            stmt.name,
            DISCORD_LIMITS.MAX_THREAD_NAME_LEN,
            say("Thread name", "Nom du fil"),
            blockId,
            triggerLabel,
          );
        }
        if (!stmt.name?.trim() && stmt.archived === undefined && stmt.locked === undefined) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Update thread needs at least a new name, archive change, or lock change.",
              "Modifier un fil demande au moins un nouveau nom, un changement d'archivage ou de verrou.",
            ),
          );
        }
        break;
      case "add_thread_member":
      case "remove_thread_member":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.thread_id, say("Thread ID", "ID du fil"), blockId, triggerLabel);
          v.checkIdOrTemplate(
            stmt.member_id,
            say("Member ID", "ID du membre"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "pin_message":
      case "unpin_message":
      case "publish_message":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Channel ID", "ID du salon"),
            blockId,
            triggerLabel,
          );
          v.checkIdOrTemplate(
            stmt.message_id,
            say("Message ID", "ID du message"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "bulk_delete_messages":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        if (stmt.count < 2 || stmt.count > 100) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Bulk delete count must be between 2 and 100.",
              "Le nombre de messages à supprimer doit être compris entre 2 et 100.",
            ),
          );
        }
        break;
      case "react":
        if (trigger && !MESSAGE_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'React cannot be used with "{triggerLabel}".',
              "Réagir n'est pas possible avec « {triggerLabel} ».",
              { triggerLabel },
            ),
          );
        }
        if (checkIntrinsic && !isEmojiOrTemplate(stmt.emoji)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              '"{emoji}" is not a valid unicode emoji or custom name:id emoji.',
              "« {emoji} » n'est ni un emoji Unicode valide ni un emoji personnalisé nom:id.",
              { emoji: stmt.emoji },
            ),
          );
        }
        break;
      case "add_role":
      case "remove_role":
        if (trigger && NO_MEMBER_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Role action cannot be used with "{triggerLabel}".',
              "L'action sur un rôle n'est pas possible avec « {triggerLabel} ».",
              { triggerLabel },
            ),
          );
        }
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.role_id, say("Role ID", "ID du rôle"), blockId, triggerLabel);
        }
        break;
      case "timeout":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Timeout cannot be used with a schedule trigger.",
              "L'exclusion temporaire n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        if (stmt.seconds <= 0 || stmt.seconds > DISCORD_LIMITS.MAX_TIMEOUT_SECONDS) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Timeout must last between 1 second and 28 days.",
              "L'exclusion temporaire doit durer de 1 seconde à 28 jours.",
            ),
          );
        }
        v.checkIdOrTemplate(
          stmt.member_id,
          say("Member ID", "ID du membre"),
          blockId,
          triggerLabel,
        );
        v.checkOptionalText(
          stmt.reason,
          DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
          say("Moderation reason", "Raison de modération"),
          blockId,
          triggerLabel,
        );
        break;
      case "kick":
      case "ban":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "{type} cannot be used with a schedule trigger.",
              "« {type} » n'est pas utilisable avec un déclencheur programmé.",
              { type: actionWord(stmt.type) },
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.member_id,
          say("Member ID", "ID du membre"),
          blockId,
          triggerLabel,
        );
        v.checkOptionalText(
          stmt.reason,
          DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
          say("Moderation reason", "Raison de modération"),
          blockId,
          triggerLabel,
        );
        break;
      case "warn_member":
        checkWarnedMember(v, stmt.member_id, trigger, blockId, triggerLabel, checkIntrinsic);
        if (checkIntrinsic) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Warning reason", "Raison de l'avertissement"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "remove_warning":
        checkWarnedMember(v, stmt.member_id, trigger, blockId, triggerLabel, checkIntrinsic);
        validateExpr(
          v,
          stmt.number,
          node?.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        break;
      case "clear_warnings":
        checkWarnedMember(v, stmt.member_id, trigger, blockId, triggerLabel, checkIntrinsic);
        break;
      case "unban":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "unban cannot be used with a schedule trigger.",
              "« débannir » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.user_id,
          say("User ID", "ID de l'utilisateur"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "remove_timeout":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "remove timeout cannot be used with a schedule trigger.",
              "« lever l'exclusion temporaire » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.member_id,
          say("Member ID", "ID du membre"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "set_nickname":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "set nickname cannot be used with a schedule trigger.",
              "« changer le pseudo » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.member_id,
          say("Member ID", "ID du membre"),
          blockId,
          triggerLabel,
        );
        if (stmt.nickname) {
          v.checkOptionalText(
            stmt.nickname,
            DISCORD_LIMITS.MAX_NICKNAME_LEN,
            say("Nickname", "Pseudo"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "moderate_voice":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "moderate voice cannot be used with a schedule trigger.",
              "La modération vocale n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.member_id,
          say("Member ID", "ID du membre"),
          blockId,
          triggerLabel,
        );
        if (stmt.action === "move") {
          if (!stmt.channel_id?.trim()) {
            v.push(
              "error",
              "missing_value",
              blockId,
              triggerLabel,
              say(
                "Voice move action requires a destination voice channel ID.",
                "Déplacer un membre en vocal demande l'ID du salon vocal de destination.",
              ),
            );
          } else {
            v.checkIdOrTemplate(
              stmt.channel_id,
              say("Destination channel ID", "ID du salon de destination"),
              blockId,
              triggerLabel,
            );
          }
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "set_member_role":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "set member role cannot be used with a schedule trigger.",
              "« donner ou retirer un rôle » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.member_id,
          say("Member ID", "ID du membre"),
          blockId,
          triggerLabel,
        );
        v.checkIdOrTemplate(stmt.role_id, say("Role ID", "ID du rôle"), blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_role":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "create role cannot be used with a schedule trigger.",
              "« créer le rôle » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_ROLE_NAME_LEN,
          say("Role name", "Nom du rôle"),
          blockId,
          triggerLabel,
        );
        if (stmt.color && !isValidHexColor(stmt.color)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              '"{color}" is not a valid hex color like #5865F2.',
              "« {color} » n'est pas une couleur hexadécimale valide, comme #5865F2.",
              { color: stmt.color },
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_role":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update role cannot be used with a schedule trigger.",
              "« modifier le rôle » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.role_id, say("Role ID", "ID du rôle"), blockId, triggerLabel);
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_ROLE_NAME_LEN,
          say("Role name", "Nom du rôle"),
          blockId,
          triggerLabel,
        );
        if (stmt.color && !isValidHexColor(stmt.color)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              '"{color}" is not a valid hex color like #5865F2.',
              "« {color} » n'est pas une couleur hexadécimale valide, comme #5865F2.",
              { color: stmt.color },
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "set_role_position":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "move role cannot be used with a schedule trigger.",
              "« déplacer le rôle » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.role_id, say("Role ID", "ID du rôle"), blockId, triggerLabel);
        if (!Number.isInteger(stmt.position) || stmt.position < 1 || stmt.position > 249) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Role position must be a whole number from 1 to 249.",
              "La position du rôle doit être un nombre entier de 1 à 249.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_guild":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "rename server cannot be used with a schedule trigger.",
              "« modifier le serveur » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        if (!stmt.name && !stmt.icon) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Server update needs a name or icon.",
              "Modifier le serveur demande un nom ou une icône.",
            ),
          );
        }
        if (stmt.name) {
          v.checkRequiredText(
            stmt.name,
            DISCORD_LIMITS.MAX_GUILD_NAME_LEN,
            say("Server name", "Nom du serveur"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.icon && !isValidImageDataUri(stmt.icon)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Server icon must be a PNG, JPEG, WebP, or GIF data URI encoded in base64.",
              "L'icône du serveur doit être une URI de données PNG, JPEG, WebP ou GIF encodée en Base64.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_guild_widget":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update server widget cannot be used with a schedule trigger.",
              "« activer le widget du serveur » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        if (stmt.channel_id) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Widget channel ID", "ID du salon du widget"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.clear_channel && stmt.channel_id) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Widget update cannot set and clear the invitation channel together.",
              "Le widget ne peut pas à la fois régler et retirer le salon d'invitation.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_guild_rules_channel":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update server rules channel cannot be used with a schedule trigger.",
              "« régler le salon du règlement » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        if (!stmt.clear_channel && !stmt.channel_id) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Rules channel update needs a channel or an explicit clear request.",
              "Régler le salon du règlement demande un salon, ou « aucun » pour le retirer.",
            ),
          );
        }
        if (stmt.channel_id) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Rules channel ID", "ID du salon du règlement"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.clear_channel && stmt.channel_id) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Rules channel update cannot set and clear a channel together.",
              "Le salon du règlement ne peut pas être réglé et retiré à la fois.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_guild_public_updates_channel":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update server public updates channel cannot be used with a schedule trigger.",
              "« régler le salon des annonces de la communauté » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        if (!stmt.clear_channel && !stmt.channel_id) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Public updates channel update needs a channel or an explicit clear request.",
              "Régler le salon des annonces de la communauté demande un salon, ou « aucun » pour le retirer.",
            ),
          );
        }
        if (stmt.channel_id) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Public updates channel ID", "ID du salon des annonces de la communauté"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.clear_channel && stmt.channel_id) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Public updates channel update cannot set and clear a channel together.",
              "Le salon des annonces de la communauté ne peut pas être réglé et retiré à la fois.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_guild_system_channel":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update server system channel cannot be used with a schedule trigger.",
              "« régler le salon des messages système » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        if (!stmt.clear_channel && !stmt.channel_id) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "System channel update needs a channel or an explicit clear request.",
              "Régler le salon des messages système demande un salon, ou « aucun » pour le retirer.",
            ),
          );
        }
        if (stmt.channel_id) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("System channel ID", "ID du salon des messages système"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.clear_channel && stmt.channel_id) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "System channel update cannot set and clear a channel together.",
              "Le salon des messages système ne peut pas être réglé et retiré à la fois.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "delete_role":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "delete role cannot be used with a schedule trigger.",
              "« supprimer le rôle » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.role_id, say("Role ID", "ID du rôle"), blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_guild_sticker":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "create server sticker cannot be used with a schedule trigger.",
              "« créer l'autocollant » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_STICKER_NAME_LEN,
          say("Sticker name", "Nom de l'autocollant"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.description,
          100,
          say("Sticker description", "Description de l'autocollant"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.tags,
          200,
          say("Sticker tags", "Tags de l'autocollant"),
          blockId,
          triggerLabel,
        );
        if (!isValidBase64(stmt.file_base64, DISCORD_LIMITS.MAX_STICKER_FILE_BYTES)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Sticker file must be non-empty Base64 data up to 512 KiB.",
              "Le fichier de l'autocollant doit être des données Base64 non vides de 512 Kio au maximum.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_guild_sticker":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update server sticker cannot be used with a schedule trigger.",
              "« modifier l'autocollant » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.sticker_id,
          say("Server sticker ID", "ID de l'autocollant du serveur"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_STICKER_NAME_LEN,
          say("Sticker name", "Nom de l'autocollant"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.description,
          100,
          say("Sticker description", "Description de l'autocollant"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.tags,
          200,
          say("Sticker tags", "Tags de l'autocollant"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_guild_emoji":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "create server emoji cannot be used with a schedule trigger.",
              "« créer l'emoji » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_EMOJI_NAME_LEN,
          say("Emoji name", "Nom de l'emoji"),
          blockId,
          triggerLabel,
        );
        if (!isValidImageDataUri(stmt.image)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Emoji image must be a PNG, JPEG, WebP, or GIF data URI encoded in base64.",
              "L'image de l'emoji doit être une URI de données PNG, JPEG, WebP ou GIF encodée en Base64.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "delete_guild_emoji":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "delete server emoji cannot be used with a schedule trigger.",
              "« supprimer l'emoji » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.emoji_id,
          say("Server emoji ID", "ID de l'emoji du serveur"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_guild_emoji":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update server emoji cannot be used with a schedule trigger.",
              "« renommer l'emoji » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.emoji_id,
          say("Server emoji ID", "ID de l'emoji du serveur"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_EMOJI_NAME_LEN,
          say("Emoji name", "Nom de l'emoji"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "delete_guild_sticker":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "delete server sticker cannot be used with a schedule trigger.",
              "« supprimer l'autocollant » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.sticker_id,
          say("Server sticker ID", "ID de l'autocollant du serveur"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_automod_rule": {
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "create AutoMod rule cannot be used with a schedule trigger.",
              "« créer la règle AutoMod » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_AUTOMOD_RULE_NAME_LEN,
          say("AutoMod rule name", "Nom de la règle AutoMod"),
          blockId,
          triggerLabel,
        );
        const keywords = stmt.keywords
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        if (
          keywords.length === 0 ||
          keywords.length > DISCORD_LIMITS.MAX_AUTOMOD_KEYWORDS ||
          keywords.some((item) => charLen(item) > DISCORD_LIMITS.MAX_AUTOMOD_KEYWORD_LEN)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "AutoMod rule needs 1–{max_automod_keywords} comma-separated keywords (max {max_automod_keyword_len} characters each).",
              "La règle AutoMod a besoin de 1 à {max_automod_keywords} mots séparés par des virgules ({max_automod_keyword_len} caractères chacun au maximum).",
              {
                max_automod_keywords: DISCORD_LIMITS.MAX_AUTOMOD_KEYWORDS,
                max_automod_keyword_len: DISCORD_LIMITS.MAX_AUTOMOD_KEYWORD_LEN,
              },
            ),
          );
        }
        if (stmt.custom_message) {
          v.checkOptionalText(
            stmt.custom_message,
            DISCORD_LIMITS.MAX_AUTOMOD_CUSTOM_MESSAGE_LEN,
            say("AutoMod explanation", "Explication AutoMod"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.alert_channel_id) {
          v.checkIdOrTemplate(
            stmt.alert_channel_id,
            say("Alert channel ID", "ID du salon d'alerte"),
            blockId,
            triggerLabel,
          );
        }
        break;
      }
      case "update_automod_rule":
      case "delete_automod_rule": {
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "{action, select, update {update} other {delete}} AutoMod rule cannot be used with a schedule trigger.",
              "« {action, select, update {modifier} other {supprimer}} la règle AutoMod » n'est pas utilisable avec un déclencheur programmé.",
              { action: stmt.type === "update_automod_rule" ? "update" : "delete" },
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.rule_id,
          say("AutoMod rule ID", "ID de la règle AutoMod"),
          blockId,
          triggerLabel,
        );
        if (stmt.type === "update_automod_rule") {
          v.checkRequiredText(
            stmt.name,
            DISCORD_LIMITS.MAX_AUTOMOD_RULE_NAME_LEN,
            say("AutoMod rule name", "Nom de la règle AutoMod"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      }
      case "delete_message":
        if (trigger && trigger.type !== "message_contains" && trigger.type !== "message_edit") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Delete triggering message only works on message triggers.",
              "Supprimer le message déclencheur ne marche qu'avec un déclencheur de message.",
            ),
          );
        }
        break;
      case "delete_message_by_id":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        v.checkIdOrTemplate(
          stmt.message_id,
          say("Message ID", "ID du message"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "clear_reactions":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        v.checkIdOrTemplate(
          stmt.message_id,
          say("Message ID", "ID du message"),
          blockId,
          triggerLabel,
        );
        if (stmt.emoji && !isEmojiOrTemplate(stmt.emoji)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              '"{emoji}" is not a valid unicode emoji or custom name:id emoji.',
              "« {emoji} » n'est ni un emoji Unicode valide ni un emoji personnalisé nom:id.",
              { emoji: stmt.emoji },
            ),
          );
        }
        break;
      case "remove_user_reaction":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        v.checkIdOrTemplate(
          stmt.message_id,
          say("Message ID", "ID du message"),
          blockId,
          triggerLabel,
        );
        v.checkIdOrTemplate(
          stmt.user_id,
          say("User ID", "ID de l'utilisateur"),
          blockId,
          triggerLabel,
        );
        if (!isEmojiOrTemplate(stmt.emoji)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              '"{emoji}" is not a valid unicode emoji or custom name:id emoji.',
              "« {emoji} » n'est ni un emoji Unicode valide ni un emoji personnalisé nom:id.",
              { emoji: stmt.emoji },
            ),
          );
        }
        break;
      case "end_poll":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Channel ID", "ID du salon"),
            blockId,
            triggerLabel,
          );
          v.checkIdOrTemplate(
            stmt.message_id,
            say("Message ID", "ID du message"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_invite":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        if (
          stmt.max_age_seconds < 0 ||
          stmt.max_age_seconds > DISCORD_LIMITS.MAX_INVITE_AGE_SECONDS
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Invite max age must be between 0 and {max_invite_age_seconds} seconds.",
              "La durée de l'invitation doit être comprise entre 0 et {max_invite_age_seconds} secondes.",
              { max_invite_age_seconds: DISCORD_LIMITS.MAX_INVITE_AGE_SECONDS },
            ),
          );
        }
        if (stmt.max_uses < 0 || stmt.max_uses > DISCORD_LIMITS.MAX_INVITE_USES) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Invite max uses must be between 0 and {max_invite_uses}.",
              "Le nombre d'utilisations de l'invitation doit être compris entre 0 et {max_invite_uses}.",
              { max_invite_uses: DISCORD_LIMITS.MAX_INVITE_USES },
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "delete_invite":
        if (!checkIntrinsic) {
          break;
        }
        {
          const trimmed = stmt.code.trim();
          if (
            !trimmed ||
            charLen(trimmed) > DISCORD_LIMITS.MAX_INVITE_CODE_LEN ||
            (!/[{}]/.test(trimmed) && /\s/.test(trimmed))
          ) {
            v.push(
              "error",
              trimmed ? "structure" : "missing_value",
              blockId,
              triggerLabel,
              say(
                "Invite code cannot be blank or contain spaces.",
                "Le code d'invitation ne peut pas être vide ni contenir d'espaces.",
              ),
            );
          }
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_scheduled_event":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "create scheduled event cannot be used with a schedule trigger.",
              "« créer l'événement » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_EVENT_NAME_LEN,
          say("Scheduled event name", "Nom de l'événement programmé"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.location,
          DISCORD_LIMITS.MAX_EVENT_LOCATION_LEN,
          say("Event location", "Lieu de l'événement"),
          blockId,
          triggerLabel,
        );
        if (stmt.description) {
          v.checkOptionalText(
            stmt.description,
            DISCORD_LIMITS.MAX_EVENT_DESCRIPTION_LEN,
            say("Event description", "Description de l'événement"),
            blockId,
            triggerLabel,
          );
        }
        if (
          stmt.starts_in_minutes < 1 ||
          stmt.starts_in_minutes > DISCORD_LIMITS.MAX_EVENT_OFFSET_MINUTES ||
          stmt.duration_minutes < 1 ||
          stmt.duration_minutes > DISCORD_LIMITS.MAX_EVENT_OFFSET_MINUTES
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Event start/duration must be between 1 and {max_event_offset_minutes} minutes.",
              "Le début et la durée de l'événement doivent être compris entre 1 et {max_event_offset_minutes} minutes.",
              { max_event_offset_minutes: DISCORD_LIMITS.MAX_EVENT_OFFSET_MINUTES },
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_scheduled_event":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update scheduled event cannot be used with a schedule trigger.",
              "« modifier l'événement » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.event_id,
          say("Event ID", "ID de l'événement"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_EVENT_NAME_LEN,
          say("Scheduled event name", "Nom de l'événement programmé"),
          blockId,
          triggerLabel,
        );
        if (stmt.description) {
          v.checkOptionalText(
            stmt.description,
            DISCORD_LIMITS.MAX_EVENT_DESCRIPTION_LEN,
            say("Event description", "Description de l'événement"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "delete_scheduled_event":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "delete scheduled event cannot be used with a schedule trigger.",
              "« supprimer l'événement » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.event_id,
          say("Event ID", "ID de l'événement"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_webhook":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_WEBHOOK_NAME_LEN,
          say("Webhook name", "Nom du webhook"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "execute_webhook":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.webhook_id,
          say("Webhook ID", "ID du webhook"),
          blockId,
          triggerLabel,
        );
        if (stmt.thread_id) {
          v.checkIdOrTemplate(stmt.thread_id, say("Thread ID", "ID du fil"), blockId, triggerLabel);
        }
        if (stmt.username) {
          v.checkOptionalText(
            stmt.username,
            DISCORD_LIMITS.MAX_WEBHOOK_NAME_LEN,
            say("Webhook username", "Nom affiché par le webhook"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.avatar_url && !isValidHttpUrl(stmt.avatar_url)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Webhook avatar URL must start with http:// or https://.",
              "L'URL de l'avatar du webhook doit commencer par http:// ou https://.",
            ),
          );
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          say("Webhook content", "Contenu du webhook"),
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateCloudFiles(v, stmt, node, triggerLabel);
        if (!stmt.content.trim() && !stmt.embeds.length) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Webhook message needs text or at least one embed.",
              "Le message du webhook a besoin d'un texte ou d'au moins un embed.",
            ),
          );
        }
        break;
      case "update_webhook":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "update webhook cannot be used with a schedule trigger.",
              "« modifier le webhook » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.webhook_id,
          say("Webhook ID", "ID du webhook"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_WEBHOOK_NAME_LEN,
          say("Webhook name", "Nom du webhook"),
          blockId,
          triggerLabel,
        );
        if (stmt.channel_id) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Channel ID", "ID du salon"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "delete_webhook":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "delete webhook cannot be used with a schedule trigger.",
              "« supprimer le webhook » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.webhook_id,
          say("Webhook ID", "ID du webhook"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_stage_instance":
      case "update_stage_instance":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "{g} cannot be used with a schedule trigger.",
              "« {g} » n'est pas utilisable avec un déclencheur programmé.",
              { g: actionWord(stmt.type.replace(/_/g, " ")) },
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.topic,
          DISCORD_LIMITS.MAX_STAGE_TOPIC_LEN,
          say("Stage topic", "Sujet de la conférence"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "delete_stage_instance":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "delete stage instance cannot be used with a schedule trigger.",
              "« terminer la conférence » n'est pas utilisable avec un déclencheur programmé.",
            ),
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_channel":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.channel_id,
          say("Channel ID", "ID du salon"),
          blockId,
          triggerLabel,
        );
        if (stmt.name) {
          v.checkOptionalText(
            stmt.name,
            DISCORD_LIMITS.MAX_CHANNEL_NAME_LEN,
            say("Channel name", "Nom du salon"),
            blockId,
            triggerLabel,
          );
        }
        if (stmt.topic) {
          v.checkOptionalText(
            stmt.topic,
            DISCORD_LIMITS.MAX_CHANNEL_TOPIC_LEN,
            say("Channel topic", "Sujet du salon"),
            blockId,
            triggerLabel,
          );
        }
        if (
          stmt.slowmode_seconds !== undefined &&
          (stmt.slowmode_seconds < 0 || stmt.slowmode_seconds > DISCORD_LIMITS.MAX_SLOWMODE_SECONDS)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Slowmode delay must be between 0 and {max_slowmode_seconds} seconds.",
              "Le mode lent doit être compris entre 0 et {max_slowmode_seconds} secondes.",
              { max_slowmode_seconds: DISCORD_LIMITS.MAX_SLOWMODE_SECONDS },
            ),
          );
        }
        if (!stmt.name?.trim() && !stmt.topic?.trim() && stmt.slowmode_seconds === undefined) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Channel update needs at least one of name, topic, or slowmode.",
              "Modifier un salon demande au moins un nom, un sujet ou un mode lent.",
            ),
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            say("Audit reason", "Raison du journal d'audit"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "trigger_typing":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(
            stmt.channel_id,
            say("Channel ID", "ID du salon"),
            blockId,
            triggerLabel,
          );
        }
        break;
      case "direct_message":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(
          stmt.member_id,
          say("Member ID", "ID du membre"),
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          say("Direct message", "Message privé"),
          blockId,
          triggerLabel,
        );
        break;
      case "if": {
        validateExpr(
          v,
          stmt.condition,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "If blocks can be nested at most {max_nesting} times.",
              "Les blocs « si » peuvent être imbriqués au plus {max_nesting} fois.",
              { max_nesting: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        const savedModalGate = state.canShowModal;
        validateStatementList(
          v,
          stmt.then,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        const afterThen = state.canShowModal;
        state.canShowModal = savedModalGate;
        validateStatementList(
          v,
          stmt.else,
          node.else ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        state.canShowModal = afterThen && state.canShowModal;
        break;
      }
      case "set_variable":
      case "set_stored_variable":
      case "set_variable_ttl":
      case "change_variable":
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Saved {scope} variables cannot be used with "{triggerLabel}".',
              "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
              { scope: scopeWord(stmt.scope), triggerLabel },
            ),
          );
        }
        if (
          checkIntrinsic &&
          stmt.type !== "set_stored_variable" &&
          !isValidVariableName(stmt.name)
        ) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Variable "{stmtName}" must be 1–32 lowercase letters, digits, or "_".',
              "La variable « {stmtName} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { stmtName: stmt.name },
            ),
          );
        }
        validateExpr(
          v,
          stmt.type === "change_variable" ? stmt.by : stmt.value,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        if (stmt.type === "set_stored_variable") {
          if (stmt.scope === "local") {
            v.push(
              "error",
              "compatibility",
              blockId,
              triggerLabel,
              say(
                "Writing a computed stored value needs a persistent variable scope.",
                "Écrire une variable nommée demande une portée enregistrée.",
              ),
            );
          }
          validateExpr(
            v,
            stmt.name,
            undefined,
            trigger,
            triggerLabel,
            0,
            blockId,
            state.callBlockId,
          );
        }
        if (stmt.type === "set_variable_ttl") {
          if (stmt.scope === "local") {
            v.push(
              "error",
              "compatibility",
              blockId,
              triggerLabel,
              say(
                "A variable TTL needs a persistent variable scope.",
                "Une durée de vie de variable demande une portée enregistrée.",
              ),
            );
          }
          validateExpr(
            v,
            stmt.ttl_seconds,
            undefined,
            trigger,
            triggerLabel,
            0,
            blockId,
            state.callBlockId,
          );
          if (
            checkIntrinsic &&
            stmt.ttl_seconds.type === "number" &&
            (stmt.ttl_seconds.value < 1 ||
              stmt.ttl_seconds.value > DISCORD_LIMITS.MAX_VARIABLE_TTL_SECONDS)
          ) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              triggerLabel,
              say(
                "Variable TTL must be between 1 and {max_variable_ttl_seconds} seconds.",
                "La durée de vie d'une variable doit être comprise entre 1 et {max_variable_ttl_seconds} secondes.",
                { max_variable_ttl_seconds: DISCORD_LIMITS.MAX_VARIABLE_TTL_SECONDS },
              ),
            );
          }
        }
        break;
      case "compare_and_set_variable":
        if (stmt.scope === "local") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Compare-and-set needs a persistent variable scope.",
              "Comparer puis mettre à jour demande une portée enregistrée.",
            ),
          );
        }
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Saved {scope} variables cannot be used with "{triggerLabel}".',
              "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
              { scope: scopeWord(stmt.scope), triggerLabel },
            ),
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Variable "{stmtName}" must be 1–32 lowercase letters, digits, or "_".',
              "La variable « {stmtName} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { stmtName: stmt.name },
            ),
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.result_var)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Local result "{result_var}" must be 1–32 lowercase letters, digits, or "_".',
              "Le résultat « {result_var} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { result_var: stmt.result_var },
            ),
          );
        }
        validateExpr(
          v,
          stmt.expected,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        validateExpr(
          v,
          stmt.value,
          undefined,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        break;
      case "transaction": {
        if (stmt.actions.some((action) => !isStorageMutation(action))) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Transactions may contain only storage mutations, never Discord actions or waits.",
              "« tout enregistrer d'un coup ou rien » ne peut contenir que des changements de variables, jamais d'actions Discord ni d'attentes.",
            ),
          );
        }
        validateStatementList(
          v,
          stmt.actions,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        break;
      }
      case "try_catch":
      case "switch":
      case "sample":
      case "measure_duration": {
        if (stmt.type === "switch") {
          validateExpr(
            v,
            stmt.value,
            node.expr,
            trigger,
            triggerLabel,
            0,
            blockId,
            state.callBlockId,
          );
          for (const [index, entry] of stmt.cases.entries()) {
            validateExpr(
              v,
              entry.value,
              node.exprs?.[index],
              trigger,
              triggerLabel,
              0,
              blockId,
              state.callBlockId,
            );
          }
        } else if (checkIntrinsic && stmt.type === "measure_duration") {
          v.checkRequiredText(
            stmt.label,
            DISCORD_LIMITS.MAX_NAME_LEN,
            say("Label", "Libellé"),
            blockId,
            triggerLabel,
          );
        } else if (
          checkIntrinsic &&
          stmt.type === "try_catch" &&
          !isValidVariableName(stmt.error_var)
        ) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Local result "{result_var}" must be 1–32 lowercase letters, digits, or "_".',
              "Le résultat « {result_var} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { result_var: stmt.error_var },
            ),
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max_nesting} times.",
              "Les blocs peuvent être imbriqués au plus {max_nesting} fois.",
              { max_nesting: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        // One branch runs: a modal can follow only if every branch still allows it.
        const savedModalGate = state.canShowModal;
        let canShowModalAfter = true;
        for (const branch of statementBranches(stmt, node)) {
          state.canShowModal = savedModalGate;
          validateStatementList(
            v,
            branch.actions,
            branch.nodes ?? [],
            trigger,
            triggerLabel,
            nesting + 1,
            state,
            subflows,
          );
          canShowModalAfter &&= state.canShowModal;
        }
        state.canShowModal = canShowModalAfter;
        break;
      }
      case "acquire_mutex":
        if (stmt.scope === "local") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Mutexes need a persistent variable scope.",
              "Les verrous demandent une portée enregistrée.",
            ),
          );
        }
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Saved {scope} variables cannot be used with "{triggerLabel}".',
              "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
              { scope: scopeWord(stmt.scope), triggerLabel },
            ),
          );
        }
        if (
          checkIntrinsic &&
          (!/^[a-z0-9_]{1,24}$/.test(stmt.name) || !isValidVariableName(stmt.result_var))
        ) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "A mutex needs a 1–24 character name and a valid local token name.",
              "Un verrou a besoin d'un nom de 1 à 24 caractères et d'un nom de variable valide pour sa clé.",
            ),
          );
        }
        validateExpr(
          v,
          stmt.ttl_seconds,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        break;
      case "release_mutex":
        if (stmt.scope === "local") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Mutexes need a persistent variable scope.",
              "Les verrous demandent une portée enregistrée.",
            ),
          );
        }
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Saved {scope} variables cannot be used with "{triggerLabel}".',
              "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
              { scope: scopeWord(stmt.scope), triggerLabel },
            ),
          );
        }
        if (checkIntrinsic && !/^[a-z0-9_]{1,24}$/.test(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "A mutex name must use 1–24 lowercase letters, digits, or _.",
              "Un nom de verrou doit faire 1 à 24 lettres minuscules, chiffres ou « _ ».",
            ),
          );
        }
        validateExpr(
          v,
          stmt.token,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        break;
      case "set_score":
      case "change_score": {
        if (stmt.scope === "local") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Scores need a persistent variable scope.",
              "Les scores demandent une portée enregistrée.",
            ),
          );
        }
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Saved {scope} variables cannot be used with "{triggerLabel}".',
              "Les variables enregistrées {scope} ne sont pas utilisables avec « {triggerLabel} ».",
              { scope: scopeWord(stmt.scope), triggerLabel },
            ),
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Scoreboard name must be a valid variable name.",
              "Le nom du classement doit être un nom de variable valide.",
            ),
          );
        }
        validateExpr(
          v,
          stmt.participant,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        validateExpr(
          v,
          stmt.type === "set_score" ? stmt.score : stmt.by,
          undefined,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        break;
      }
      case "wait":
        if (
          checkIntrinsic &&
          (stmt.seconds <= 0 || stmt.seconds > DISCORD_LIMITS.MAX_WAIT_SECONDS)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Waits must last 1 to {max_wait_seconds} seconds.",
              "Une attente doit durer de 1 à {max_wait_seconds} secondes.",
              { max_wait_seconds: DISCORD_LIMITS.MAX_WAIT_SECONDS },
            ),
          );
        }
        state.canShowModal = false;
        break;
      case "call_subflow": {
        const entry = subflows.get(stmt.name);
        if (!entry) {
          if (checkIntrinsic) {
            v.push(
              "error",
              "missing_value",
              blockId,
              triggerLabel,
              say(
                'No subflow named "{stmtName}" is defined.',
                "Aucun sous-flux nommé « {stmtName} » n'est défini.",
                { stmtName: stmt.name },
              ),
            );
          }
          break;
        }
        if (state.subflowStack.includes(stmt.name)) {
          if (checkIntrinsic) {
            v.push(
              "error",
              "structure",
              blockId,
              triggerLabel,
              say(
                'Subflow "{stmtName}" cannot call itself recursively.',
                "Le sous-flux « {stmtName} » ne peut pas s'appeler lui-même.",
                { stmtName: stmt.name },
              ),
            );
          }
          break;
        }
        const callDepth = state.subflowStack.length - (trigger === null ? 1 : 0);
        if (callDepth >= DISCORD_LIMITS.MAX_SUBFLOW_DEPTH) {
          if (checkIntrinsic) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              triggerLabel,
              say(
                "Subflows can be nested at most {max_subflow_depth} levels deep.",
                "Les sous-flux peuvent être imbriqués sur au plus {max_subflow_depth} niveaux.",
                { max_subflow_depth: DISCORD_LIMITS.MAX_SUBFLOW_DEPTH },
              ),
            );
          }
          break;
        }
        const prevCallBlockId = state.callBlockId;
        state.callBlockId = state.callBlockId ?? blockId;
        state.subflowStack.push(stmt.name);
        validateStatementList(
          v,
          entry.subflow.actions,
          entry.node.actions,
          trigger,
          triggerLabel,
          nesting,
          state,
          subflows,
        );
        state.subflowStack.pop();
        state.callBlockId = prevCallBlockId;
        break;
      }
      case "stop":
        break;
      case "confirm": {
        requireInteraction(
          v,
          trigger,
          blockId,
          triggerLabel,
          say("Asking for a confirmation", "Demander une confirmation"),
        );
        if (checkIntrinsic) {
          v.checkRequiredText(
            stmt.content,
            DISCORD_LIMITS.MAX_MESSAGE_LEN,
            say("Question", "Question"),
            blockId,
            triggerLabel,
          );
          for (const label of [stmt.yes_label, stmt.no_label]) {
            v.checkRequiredText(
              label,
              DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN,
              say("Button label", "Libellé du bouton"),
              blockId,
              triggerLabel,
            );
          }
          if (i + 1 < statements.length) {
            v.push(
              "error",
              "structure",
              nodes[i + 1]?.blockId ?? blockId,
              triggerLabel,
              say(
                "The run ends when it asks for a confirmation: put what follows under one of its buttons.",
                "L'exécution s'arrête quand elle demande une confirmation : mettez la suite sous l'un de ses boutons.",
              ),
            );
          }
        }
        state.canShowModal = false;
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max} times.",
              "Les blocs peuvent être imbriqués au plus {max} fois.",
              { max: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        // The click starts another run, outside of the loops around the question.
        const { loopDepth } = state;
        state.loopDepth = 0;
        for (const [branch, branchNodes] of [
          [stmt.then, node.then],
          [stmt.else, node.else],
        ] as const) {
          validateStatementList(
            v,
            branch,
            branchNodes ?? [],
            trigger,
            triggerLabel,
            nesting + 1,
            state,
            subflows,
          );
        }
        state.loopDepth = loopDepth;
        break;
      }
      case "paginate":
        requireInteraction(
          v,
          trigger,
          blockId,
          triggerLabel,
          say("Showing a list in pages", "Afficher une liste en pages"),
        );
        state.canShowModal = false;
        if (checkIntrinsic) {
          v.checkRequiredText(
            stmt.title,
            DISCORD_LIMITS.MAX_EMBED_TITLE_LEN,
            say("List title", "Titre de la liste"),
            blockId,
            triggerLabel,
          );
          if (stmt.per_page < 1 || stmt.per_page > MAX_PAGE_ITEMS) {
            v.push(
              "error",
              "structure",
              blockId,
              triggerLabel,
              say(
                "A page can hold between 1 and {max} items.",
                "Une page peut contenir entre 1 et {max} éléments.",
                { max: MAX_PAGE_ITEMS },
              ),
            );
          }
        }
        validateExpr(v, stmt.list, node.expr, trigger, triggerLabel, 0, blockId, state.callBlockId);
        break;
      case "suggest":
        if (trigger && trigger.type !== "autocomplete") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "“Suggest the choices” only works under “when someone types in an option”.",
              "« suggérer les choix » ne fonctionne que sous « quand quelqu'un écrit dans une option ».",
            ),
          );
        }
        validateExpr(v, stmt.list, node.expr, trigger, triggerLabel, 0, blockId, state.callBlockId);
        break;
      case "repeat":
        validateExpr(
          v,
          stmt.count,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        if (
          checkIntrinsic &&
          stmt.index_var !== undefined &&
          !isValidVariableName(stmt.index_var)
        ) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Variable "{index_var}" must be 1–32 lowercase letters, digits, or "_".',
              "La variable « {index_var} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { index_var: stmt.index_var },
            ),
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max_nesting} times.",
              "Les blocs peuvent être imbriqués au plus {max_nesting} fois.",
              { max_nesting: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        state.canShowModal = false;
        state.loopDepth += 1;
        validateStatementList(
          v,
          stmt.do,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        state.loopDepth -= 1;
        break;
      case "while":
        validateExpr(
          v,
          stmt.condition,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        if (
          checkIntrinsic &&
          (stmt.max_turns < 1 || stmt.max_turns > DISCORD_LIMITS.MAX_REPEAT_COUNT)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "A while loop can run between 1 and {max} turns.",
              "Une boucle « tant que » peut faire entre 1 et {max} tours.",
              { max: DISCORD_LIMITS.MAX_REPEAT_COUNT },
            ),
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max} times.",
              "Les blocs peuvent être imbriqués au plus {max} fois.",
              { max: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        state.canShowModal = false;
        state.loopDepth += 1;
        validateStatementList(
          v,
          stmt.do,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        state.loopDepth -= 1;
        break;
      case "for_each":
        validateExpr(v, stmt.list, node.expr, trigger, triggerLabel, 0, blockId, state.callBlockId);
        if (checkIntrinsic && (!stmt.separator || charLen(stmt.separator) > 16)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "List separator must be 1 to 16 characters.",
              "Le séparateur de liste doit faire 1 à 16 caractères.",
            ),
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.item_var)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Variable "{item_var}" must be 1–32 lowercase letters, digits, or "_".',
              "La variable « {item_var} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { item_var: stmt.item_var },
            ),
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max_nesting} times.",
              "Les blocs peuvent être imbriqués au plus {max_nesting} fois.",
              { max_nesting: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        state.canShowModal = false;
        state.loopDepth += 1;
        validateStatementList(
          v,
          stmt.do,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        state.loopDepth -= 1;
        break;
      case "for_each_value":
        validateExpr(v, stmt.list, node.expr, trigger, triggerLabel, 0, blockId, state.callBlockId);
        if (checkIntrinsic && !isValidVariableName(stmt.item_var)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Value local "{item_var}" must be 1–32 lowercase letters, digits, or "_".',
              "La variable d'élément « {item_var} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { item_var: stmt.item_var },
            ),
          );
        }
        if (
          checkIntrinsic &&
          stmt.index_var !== undefined &&
          !isValidVariableName(stmt.index_var)
        ) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Index local "{index_var}" must be 1–32 lowercase letters, digits, or "_".',
              "La variable de numéro du tour « {index_var} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { index_var: stmt.index_var },
            ),
          );
        }
        if (checkIntrinsic && stmt.index_var && stmt.index_var === stmt.item_var) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Native for-each item and index locals must use different names.",
              "L'élément et le numéro du tour d'une boucle doivent avoir des noms différents.",
            ),
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max_nesting} times.",
              "Les blocs peuvent être imbriqués au plus {max_nesting} fois.",
              { max_nesting: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        state.canShowModal = false;
        state.loopDepth += 1;
        validateStatementList(
          v,
          stmt.do,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        state.loopDepth -= 1;
        break;
      case "break":
      case "continue":
        if (checkIntrinsic && state.loopDepth === 0) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            stmt.type === "break"
              ? say(
                  "Break loop can only be used inside a repeat or for-each loop.",
                  "« sortir de la boucle » n'est utilisable que dans une boucle.",
                )
              : say(
                  "Next iteration can only be used inside a repeat or for-each loop.",
                  "« passer au tour de boucle suivant » n'est utilisable que dans une boucle.",
                ),
          );
        }
        break;
      case "cooldown": {
        validateExpr(
          v,
          stmt.seconds,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Saved {scope} cooldowns cannot be used with "{triggerLabel}".',
              "Les délais de récupération {scope} ne sont pas utilisables avec « {triggerLabel} ».",
              { scope: scopeWord(stmt.scope), triggerLabel },
            ),
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.key)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Cooldown key "{key}" must be 1–32 lowercase letters, digits, or "_".',
              "Le nom du délai de récupération « {key} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { key: stmt.key },
            ),
          );
        }
        if (
          checkIntrinsic &&
          stmt.seconds.type === "number" &&
          (stmt.seconds.value < 1 || stmt.seconds.value > DISCORD_LIMITS.MAX_COOLDOWN_SECONDS)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Cooldown duration must be between 1 and {max_cooldown_seconds} seconds.",
              "Le délai de récupération doit être compris entre 1 et {max_cooldown_seconds} secondes.",
              { max_cooldown_seconds: DISCORD_LIMITS.MAX_COOLDOWN_SECONDS },
            ),
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max_nesting} times.",
              "Les blocs peuvent être imbriqués au plus {max_nesting} fois.",
              { max_nesting: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        const savedModalGate = state.canShowModal;
        validateStatementList(
          v,
          stmt.on_cooldown,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        state.canShowModal = savedModalGate;
        break;
      }
      case "parallel": {
        if (
          checkIntrinsic &&
          (stmt.actions.length < 2 ||
            stmt.actions.length > DISCORD_LIMITS.MAX_PARALLEL_ACTIONS ||
            stmt.actions.some((action) => !isParallelSafeStatement(action)))
        ) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "Parallel needs 2 to {max_parallel_actions} independent HTTP, metric, owner-notification, or log actions.",
              "« faire en même temps » a besoin de 2 à {max_parallel_actions} actions indépendantes : HTTP, compteur, message au propriétaire ou journal.",
              { max_parallel_actions: DISCORD_LIMITS.MAX_PARALLEL_ACTIONS },
            ),
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max_nesting} times.",
              "Les blocs peuvent être imbriqués au plus {max_nesting} fois.",
              { max_nesting: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        state.canShowModal = false;
        validateStatementList(
          v,
          stmt.actions,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        break;
      }
      case "retry":
      case "action_timeout": {
        const label =
          stmt.type === "retry"
            ? say("Retry", "Nouvel essai")
            : say("Action timeout", "Délai maximum d'une action");
        const countValid = stmt.actions.length === 1;
        const actionValid = countValid && isRetryTimeoutSafeStatement(stmt.actions[0]!);
        if (checkIntrinsic && !actionValid) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            say(
              "{label} needs exactly one safe action: an HTTP GET request, Discord read, or typing indicator.",
              "{label} : il faut exactement une action sans risque, soit une requête HTTP GET, une lecture Discord ou l'indicateur « écrit… ».",
              { label },
            ),
          );
        }
        if (
          checkIntrinsic &&
          stmt.type === "retry" &&
          (stmt.attempts < 1 || stmt.attempts > DISCORD_LIMITS.MAX_FLOW_RETRY_ATTEMPTS)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Retry attempts must be between 1 and {max_flow_retry_attempts}.",
              "Le nombre d'essais doit être compris entre 1 et {max_flow_retry_attempts}.",
              { max_flow_retry_attempts: DISCORD_LIMITS.MAX_FLOW_RETRY_ATTEMPTS },
            ),
          );
        }
        if (
          checkIntrinsic &&
          stmt.type === "retry" &&
          (stmt.backoff_seconds < 1 ||
            stmt.backoff_seconds > DISCORD_LIMITS.MAX_FLOW_RETRY_BACKOFF_SECONDS)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Retry backoff must be between 1 and {max_flow_retry_backoff_seconds} seconds.",
              "L'attente entre deux essais doit être comprise entre 1 et {max_flow_retry_backoff_seconds} secondes.",
              { max_flow_retry_backoff_seconds: DISCORD_LIMITS.MAX_FLOW_RETRY_BACKOFF_SECONDS },
            ),
          );
        }
        if (
          checkIntrinsic &&
          stmt.type === "action_timeout" &&
          (stmt.seconds < 1 || stmt.seconds > DISCORD_LIMITS.MAX_FLOW_TIMEOUT_SECONDS)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Action timeout must be between 1 and {max_flow_timeout_seconds} seconds.",
              "Le délai maximum d'une action doit être compris entre 1 et {max_flow_timeout_seconds} secondes.",
              { max_flow_timeout_seconds: DISCORD_LIMITS.MAX_FLOW_TIMEOUT_SECONDS },
            ),
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Blocks can be nested at most {max_nesting} times.",
              "Les blocs peuvent être imbriqués au plus {max_nesting} fois.",
              { max_nesting: DISCORD_LIMITS.MAX_NESTING },
            ),
          );
          break;
        }
        state.canShowModal = false;
        validateStatementList(
          v,
          stmt.actions,
          node.then ?? [],
          trigger,
          triggerLabel,
          nesting + 1,
          state,
          subflows,
        );
        break;
      }
      case "debounce":
        validateExpr(
          v,
          stmt.seconds,
          node.expr,
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        validateExpr(
          v,
          stmt.payload,
          node.exprs?.[0],
          trigger,
          triggerLabel,
          0,
          blockId,
          state.callBlockId,
        );
        if (checkIntrinsic && stmt.scope === "local") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              "Debounce needs a persistent scope so it survives between events.",
              "« est calme depuis » demande une portée enregistrée, pour durer d'un événement à l'autre.",
            ),
          );
        }
        if (stmt.scope !== "local" && !supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Saved {scope} debounces cannot be used with "{triggerLabel}".',
              "Les attentes de calme {scope} ne sont pas utilisables avec « {triggerLabel} ».",
              { scope: scopeWord(stmt.scope), triggerLabel },
            ),
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.key)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Debounce key "{key}" must be 1–32 lowercase letters, digits, or "_".',
              "Le nom de l'attente de calme « {key} » doit faire 1 à 32 lettres minuscules, chiffres ou « _ ».",
              { key: stmt.key },
            ),
          );
        }
        if (checkIntrinsic && !isValidDiscordName(stmt.event_name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'Custom event name "{event_name}" must be 1–32 lowercase letters, digits, "-" or "_".',
              "Le nom d'événement personnalisé « {event_name} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
              { event_name: stmt.event_name },
            ),
          );
        } else if (checkIntrinsic && !state.customEventNames.has(stmt.event_name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'No custom event named "{event_name}" is defined.',
              "Aucun événement personnalisé nommé « {event_name} » n'est défini.",
              { event_name: stmt.event_name },
            ),
          );
        }
        if (
          checkIntrinsic &&
          stmt.seconds.type === "number" &&
          (stmt.seconds.value < 1 || stmt.seconds.value > DISCORD_LIMITS.MAX_COOLDOWN_SECONDS)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "Debounce duration must be between 1 and {max_cooldown_seconds} seconds.",
              "L'attente de calme doit être comprise entre 1 et {max_cooldown_seconds} secondes.",
              { max_cooldown_seconds: DISCORD_LIMITS.MAX_COOLDOWN_SECONDS },
            ),
          );
        }
        state.canShowModal = false;
        break;
      case "rss_subscription":
        if (checkIntrinsic && !state.feedUrls.has(stmt.url))
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              "Declare a new RSS item trigger for this URL first.",
              "Ajoutez d'abord un déclencheur de nouvel article RSS pour cette URL.",
            ),
          );
        break;
      case "rss_read":
      case "websub_publish": {
        if (!checkIntrinsic) break;
        for (const url of stmt.type === "rss_read" ? [stmt.url] : [stmt.url, stmt.hub]) {
          const err = validateHttpUrlTemplate(url);
          if (err || url.includes("{secret:") || url.includes("#"))
            v.push(
              "error",
              "missing_value",
              blockId,
              triggerLabel,
              err ??
                say(
                  "Feed URLs cannot contain secrets or fragments.",
                  "L'URL d'un flux ne peut contenir ni secret ni fragment.",
                ),
            );
        }
        if (stmt.type === "rss_read" && !state.customEventNames.has(stmt.event_name))
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            say(
              'No custom event named "{event_name}" is defined.',
              "Aucun événement personnalisé nommé « {event_name} » n'est défini.",
              { event_name: stmt.event_name },
            ),
          );
        break;
      }
      case "http_request": {
        if (stmt.json_body) {
          validateExpr(v, stmt.json_body, node.expr, trigger, triggerLabel, 0, blockId);
        }
        if (!checkIntrinsic) {
          break;
        }
        const urlErr = validateHttpUrlTemplate(stmt.url);
        if (urlErr) {
          v.push("error", "discord_limit", blockId, triggerLabel, urlErr);
        }
        if (stmt.headers) {
          const headerErr = validateHttpHeaders(stmt.headers);
          if (headerErr) {
            v.push("error", "discord_limit", blockId, triggerLabel, headerErr);
          }
        }
        if ((stmt.body?.trim().length ?? 0) > DISCORD_LIMITS.MAX_HTTP_BODY_LEN) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "HTTP request body must be at most {max_http_body_len} characters.",
              "Le corps de la requête HTTP doit faire au plus {max_http_body_len} caractères.",
              { max_http_body_len: DISCORD_LIMITS.MAX_HTTP_BODY_LEN },
            ),
          );
        }
        if (stmt.body?.trim() && stmt.json_body) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "An HTTP request can use either a text body or a JSON body, not both.",
              "Une requête HTTP a soit un corps de texte, soit un corps JSON, pas les deux.",
            ),
          );
        }
        if (
          stmt.timeout_seconds !== undefined &&
          (!Number.isInteger(stmt.timeout_seconds) ||
            stmt.timeout_seconds < 1 ||
            stmt.timeout_seconds > 30)
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "HTTP timeout must be an integer between 1 and 30 seconds.",
              "Le délai maximum HTTP doit être un nombre entier de 1 à 30 secondes.",
            ),
          );
        }
        if (stmt.retry) {
          if (
            !Number.isInteger(stmt.retry.attempts) ||
            stmt.retry.attempts < 1 ||
            stmt.retry.attempts > 5
          ) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              triggerLabel,
              say(
                "HTTP retry attempts must be an integer between 1 and 5.",
                "Le nombre d'essais HTTP doit être un nombre entier de 1 à 5.",
              ),
            );
          }
          if (
            !Number.isInteger(stmt.retry.backoff_seconds) ||
            stmt.retry.backoff_seconds < 1 ||
            stmt.retry.backoff_seconds > 60
          ) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              triggerLabel,
              say(
                "HTTP retry backoff must be an integer between 1 and 60 seconds.",
                "L'attente entre deux essais HTTP doit être un nombre entier de 1 à 60 secondes.",
              ),
            );
          }
        }
        if (stmt.pagination) {
          if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(stmt.pagination.page_parameter)) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              triggerLabel,
              say(
                "HTTP pagination needs a valid query parameter name.",
                "La pagination HTTP a besoin d'un nom de paramètre d'URL valide.",
              ),
            );
          }
          if (
            !Number.isInteger(stmt.pagination.max_pages) ||
            stmt.pagination.max_pages < 1 ||
            stmt.pagination.max_pages > 10
          ) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              triggerLabel,
              say(
                "HTTP pagination must fetch between 1 and 10 pages.",
                "La pagination HTTP doit lire de 1 à 10 pages.",
              ),
            );
          }
        }
        break;
      }
      case "discord_read": {
        if (
          !Number.isInteger(stmt.limit ?? 25) ||
          (stmt.limit ?? 25) < 1 ||
          (stmt.limit ?? 25) > 100
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "A Discord read limit must be an integer between 1 and 100.",
              "La limite d'une lecture Discord doit être un nombre entier de 1 à 100.",
            ),
          );
        }
        if (
          !Number.isInteger(stmt.attachment_index ?? 0) ||
          (stmt.attachment_index ?? 0) < 0 ||
          (stmt.attachment_index ?? 0) > 99
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "An attachment index must be an integer between 0 and 99.",
              "L'indice d'un fichier doit être un nombre entier de 0 à 99.",
            ),
          );
        }
        break;
      }
      case "webhook_response": {
        if (trigger && trigger.type !== "webhook_received") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            say(
              'Webhook response cannot be used with "{triggerLabel}".',
              "La réponse au webhook n'est pas utilisable avec « {triggerLabel} ».",
              { triggerLabel },
            ),
          );
        }
        if (stmt.json_body) {
          validateExpr(
            v,
            stmt.json_body,
            node.expr,
            trigger,
            triggerLabel,
            0,
            blockId,
            state.callBlockId,
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        if (!Number.isInteger(stmt.status) || stmt.status < 200 || stmt.status > 599) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              'HTTP response status "{status}" must be between 200 and 599.',
              "Le statut de réponse HTTP « {status} » doit être compris entre 200 et 599.",
              { status: stmt.status },
            ),
          );
        }
        if (stmt.headers) {
          const headerErr =
            validateHttpHeaders(stmt.headers) ?? reservedWebhookResponseHeader(stmt.headers);
          if (headerErr) {
            v.push("error", "discord_limit", blockId, triggerLabel, headerErr);
          }
        }
        if ((stmt.body?.trim().length ?? 0) > DISCORD_LIMITS.MAX_HTTP_BODY_LEN) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "HTTP response body must be at most {max_http_body_len} characters.",
              "Le corps de la réponse HTTP doit faire au plus {max_http_body_len} caractères.",
              { max_http_body_len: DISCORD_LIMITS.MAX_HTTP_BODY_LEN },
            ),
          );
        }
        if (stmt.body?.trim() && stmt.json_body) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            say(
              "A webhook response can use either a text body or a JSON body, not both.",
              "Une réponse au webhook a soit un corps de texte, soit un corps JSON, pas les deux.",
            ),
          );
        }
        break;
      }
    }
  }
}

const RESTRICTED_HTTP_HEADERS = new Set([
  "host",
  "content-length",
  "transfer-encoding",
  "connection",
  "te",
  "upgrade",
  "keep-alive",
  "trailer",
]);

function validateHttpUrlTemplate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return say(
      "HTTP request URL cannot be empty.",
      "L'URL de la requête HTTP ne peut pas être vide.",
    );
  }
  if (trimmed.length > DISCORD_LIMITS.MAX_URL_LEN) {
    return say(
      "HTTP request URL must be at most {max_url_len} characters.",
      "L'URL de la requête HTTP doit faire au plus {max_url_len} caractères.",
      { max_url_len: DISCORD_LIMITS.MAX_URL_LEN },
    );
  }
  if (/[\s\p{Cc}]/u.test(trimmed)) {
    return say(
      "HTTP request URL cannot contain whitespace or control characters.",
      "L'URL de la requête HTTP ne peut pas contenir d'espaces ni de caractères de contrôle.",
    );
  }
  if (trimmed.startsWith("http://")) {
    return say(
      "HTTP request URL must use https:// (http:// is not allowed).",
      "L'URL de la requête HTTP doit utiliser https:// (http:// n'est pas autorisé).",
    );
  }
  if (trimmed.startsWith("https://")) {
    const rest = trimmed.slice("https://".length);
    const authority = rest.split(/[/?#]/, 1)[0] ?? "";
    if (!authority) {
      return say(
        "HTTP request URL must include a hostname.",
        "L'URL de la requête HTTP doit contenir un nom de domaine.",
      );
    }
    if (authority.includes("@")) {
      return say(
        "HTTP request URL cannot contain username or password credentials.",
        "L'URL de la requête HTTP ne peut pas contenir d'identifiant ni de mot de passe.",
      );
    }
    const host = authority.startsWith("[")
      ? authority.slice(
          1,
          authority.indexOf("]") === -1 ? authority.length : authority.indexOf("]"),
        )
      : (authority.split(":", 1)[0] ?? "");
    const lower = host.replace(/\.+$/, "").toLowerCase();
    if (
      !lower ||
      lower === "localhost" ||
      lower.endsWith(".localhost") ||
      lower.endsWith(".local") ||
      lower.endsWith(".internal") ||
      lower === "127.0.0.1" ||
      lower === "0.0.0.0" ||
      lower === "::1"
    ) {
      return say(
        "HTTP request URL cannot target localhost or internal addresses.",
        "L'URL de la requête HTTP ne peut pas viser localhost ni une adresse interne.",
      );
    }
    return null;
  }
  if (trimmed.startsWith("{")) {
    return null;
  }
  return say(
    "HTTP request URL must start with https:// or a template placeholder.",
    "L'URL de la requête HTTP doit commencer par https:// ou par un placeholder.",
  );
}

/**
 * Headers the server sets on every webhook reply (`RESERVED_WEBHOOK_RESPONSE_HEADERS` in
 * crates/program): a program cannot set cookies or loosen the sandbox its reply is served in.
 */
const RESERVED_WEBHOOK_RESPONSE_HEADERS = new Set([
  "set-cookie",
  "content-security-policy",
  "x-content-type-options",
]);

function reservedWebhookResponseHeader(raw: string): string | null {
  for (const line of raw.split(/\r?\n/)) {
    const name = line.slice(0, line.indexOf(":")).trim();
    if (RESERVED_WEBHOOK_RESPONSE_HEADERS.has(name.toLowerCase())) {
      return say(
        'Header "{name}" cannot be set on a webhook response.',
        "L'en-tête « {name} » ne peut pas être défini sur une réponse au webhook.",
        { name },
      );
    }
  }
  return null;
}

function validateHttpHeaders(raw: string): string | null {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length > DISCORD_LIMITS.MAX_HTTP_HEADERS) {
    return say(
      "HTTP requests can include at most {max_http_headers} headers.",
      "Une requête HTTP peut avoir au plus {max_http_headers} en-têtes.",
      { max_http_headers: DISCORD_LIMITS.MAX_HTTP_HEADERS },
    );
  }
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon <= 0) {
      return say(
        'Invalid HTTP header "{line}": expected "Name: Value".',
        "En-tête HTTP « {line} » invalide : le format attendu est « Nom: Valeur ».",
        { line },
      );
    }
    const name = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
      return say('Invalid HTTP header name "{name}".', "Nom d'en-tête HTTP « {name} » invalide.", {
        name,
      });
    }
    const lower = name.toLowerCase();
    if (RESTRICTED_HTTP_HEADERS.has(lower) || lower.startsWith("proxy-")) {
      return say(
        'HTTP header "{name}" is managed automatically and cannot be overridden.',
        "L'en-tête HTTP « {name} » est géré automatiquement et ne peut pas être remplacé.",
        { name },
      );
    }
    if (/[\r\n\0]/.test(value)) {
      return say(
        'HTTP header "{name}" contains invalid control characters.',
        "L'en-tête HTTP « {name} » contient des caractères de contrôle invalides.",
        { name },
      );
    }
  }
  return null;
}

/** The option must exist, accept suggestions, and have no other list. */
function validateAutocomplete(
  v: Validator,
  trigger: AutocompleteTrigger,
  blockId: string,
  label: string,
  known: Set<string>,
): void {
  const command = autocompleteCommand(trigger);
  if (!v.options) {
    v.push(
      "error",
      "missing_value",
      blockId,
      label,
      say('No slash command named "{command}".', "Aucune commande slash nommée « {command} ».", {
        command,
      }),
    );
    return;
  }
  const option = v.options.find((candidate) => candidate.name === trigger.option);
  if (!option) {
    v.push(
      "error",
      "missing_value",
      blockId,
      label,
      say(
        '"{command}" has no option named "{option}".',
        "« {command} » n'a pas d'option nommée « {option} ».",
        { command, option: trigger.option },
      ),
    );
    return;
  }
  if (option.kind !== "string" && option.kind !== "integer" && option.kind !== "number") {
    v.push(
      "error",
      "compatibility",
      blockId,
      label,
      say(
        'Option "{option}" supports suggestions only for text, integer, or decimal kinds.',
        "L'option « {option} » n'accepte des suggestions que pour les types texte, entier ou décimal.",
        { option: option.name },
      ),
    );
  }
  if (option.choices?.length || option.autocomplete?.length) {
    v.push(
      "error",
      "structure",
      blockId,
      label,
      say(
        'Option "{option}" already has a list of choices or suggestions: remove it, or this trigger.',
        "L'option « {option} » a déjà une liste de choix ou de suggestions : retirez-la, ou retirez ce déclencheur.",
        { option: option.name },
      ),
    );
  }
  const path = `${command} ${option.name}`;
  if (known.has(path)) {
    v.push(
      "error",
      "structure",
      blockId,
      label,
      say(
        'Option "{option}" of "{command}" already has a trigger for its suggestions.',
        "L'option « {option} » de « {command} » a déjà un déclencheur pour ses suggestions.",
        { option: option.name, command },
      ),
    );
  }
  known.add(path);
}

function validateTrigger(
  v: Validator,
  handler: Handler,
  node: HandlerNode,
  state: {
    slashCommands: Set<string>;
    subcommands: Set<string>;
    subcommandNamesByCmd: Map<
      string,
      {
        subs: Set<string>;
        groups: Set<string>;
        groupSubs: Map<string, number>;
        availability: string;
      }
    >;
    userCommands: Set<string>;
    messageCommands: Set<string>;
    buttons: Set<string>;
    selects: Set<string>;
    modals: Set<string>;
    schedulesCount: number;
    handlesErrors: boolean;
    autocompletes: Set<string>;
    feeds: Set<string>;
    webhooks: Set<string>;
  },
): void {
  const trigger = handler.trigger;
  const blockId = node.triggerBlockId;
  const label = triggerSummary(trigger);

  const countSchedule = (): void => {
    state.schedulesCount += 1;
    if (state.schedulesCount > DISCORD_LIMITS.MAX_SCHEDULES) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        label,
        say(
          "A bot can have at most {max_schedules} scheduled triggers.",
          "Un bot peut avoir au plus {max_schedules} déclencheurs programmés.",
          { max_schedules: DISCORD_LIMITS.MAX_SCHEDULES },
        ),
      );
    }
  };

  const validateCommandAvailability = (
    command: Extract<
      Trigger,
      { type: "slash_command" | "slash_subcommand" | "user_command" | "message_command" }
    >,
  ): void => {
    const contexts = command.contexts ?? ["guild"];
    const integrationTypes = command.integration_types ?? ["guild_install"];
    if (contexts.length === 0) {
      v.push(
        "error",
        "compatibility",
        blockId,
        label,
        say(
          "A command needs at least one Discord context.",
          "Une commande a besoin d'au moins un endroit où être disponible.",
        ),
      );
    }
    if (integrationTypes.length === 0) {
      v.push(
        "error",
        "compatibility",
        blockId,
        label,
        say(
          "A command needs at least one Discord installation type.",
          "Une commande a besoin d'au moins un type d'installation Discord.",
        ),
      );
    }
    if (contexts.includes("private_channel") && !integrationTypes.includes("user_install")) {
      v.push(
        "error",
        "compatibility",
        blockId,
        label,
        say(
          "PRIVATE_CHANNEL requires a user-installable Discord application.",
          "PRIVATE_CHANNEL demande une application Discord installable sur un compte.",
        ),
      );
    }
    if (
      (!contexts.includes("guild") || integrationTypes.includes("user_install")) &&
      actionsUseServerFeature(handler.actions)
    ) {
      v.push(
        "error",
        "compatibility",
        blockId,
        label,
        say(
          "Server-only actions require a guild-only command until the flow proves the bot is in the server.",
          "Les actions de serveur demandent une commande réservée aux serveurs, tant que rien ne prouve que le bot est dans le serveur.",
        ),
      );
    }
  };

  switch (trigger.type) {
    case "slash_command": {
      validateCommandAvailability(trigger);
      if (!isValidDiscordName(trigger.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            'Command name "{triggerName}" must be 1–32 lowercase letters, digits, "-" or "_".',
            "Le nom de commande « {triggerName} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
            { triggerName: trigger.name },
          ),
        );
      } else {
        if (state.subcommandNamesByCmd.has(trigger.name)) {
          v.push(
            "error",
            "structure",
            blockId,
            label,
            say(
              'Command "/{triggerName}" cannot mix top-level actions and subcommands.',
              "La commande « /{triggerName} » ne peut pas avoir à la fois des actions directes et des sous-commandes.",
              { triggerName: trigger.name },
            ),
          );
        }
        if (state.slashCommands.has(trigger.name)) {
          v.push(
            "error",
            "structure",
            blockId,
            label,
            say(
              'Command "/{triggerName}" is defined more than once.',
              "La commande « /{triggerName} » est définie plusieurs fois.",
              { triggerName: trigger.name },
            ),
          );
        } else {
          state.slashCommands.add(trigger.name);
        }
      }
      if (!isValidDescription(trigger.description)) {
        v.push(
          "error",
          trigger.description.trim() ? "discord_limit" : "missing_value",
          blockId,
          label,
          say(
            "Command description must be 1–100 characters.",
            "La description de la commande doit faire 1 à 100 caractères.",
          ),
        );
      }
      validateOptions(v, trigger.options, node.optionBlockIds, label);
      break;
    }
    case "slash_subcommand": {
      validateCommandAvailability(trigger);
      if (!isValidDiscordName(trigger.command)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            'Command name "{command}" must be 1–32 lowercase letters, digits, "-" or "_".',
            "Le nom de commande « {command} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
            { command: trigger.command },
          ),
        );
      }
      const group = trigger.group?.trim() || undefined;
      if (group && !isValidDiscordName(group)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            'Subcommand group "{group}" must be 1–32 lowercase letters, digits, "-" or "_".',
            "Le nom du groupe de sous-commandes « {group} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
            { group },
          ),
        );
      }
      if (!isValidDiscordName(trigger.subcommand)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            'Subcommand name "{subcommand}" must be 1–32 lowercase letters, digits, "-" or "_".',
            "Le nom de sous-commande « {subcommand} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
            { subcommand: trigger.subcommand },
          ),
        );
      }
      if (!isValidDescription(trigger.description)) {
        v.push(
          "error",
          trigger.description.trim() ? "discord_limit" : "missing_value",
          blockId,
          label,
          say(
            "Subcommand description must be 1–100 characters.",
            "La description de la sous-commande doit faire 1 à 100 caractères.",
          ),
        );
      }
      if (
        isValidDiscordName(trigger.command) &&
        isValidDiscordName(trigger.subcommand) &&
        (!group || isValidDiscordName(group))
      ) {
        if (state.slashCommands.has(trigger.command)) {
          v.push(
            "error",
            "structure",
            blockId,
            label,
            say(
              'Command "/{command}" cannot mix top-level actions and subcommands.',
              "La commande « /{command} » ne peut pas avoir à la fois des actions directes et des sous-commandes.",
              { command: trigger.command },
            ),
          );
        }
        const key = `${trigger.command}\0${group ?? ""}\0${trigger.subcommand}`;
        if (state.subcommands.has(key)) {
          v.push(
            "error",
            "structure",
            blockId,
            label,
            say(
              'Subcommand "{label}" is defined more than once.',
              "La sous-commande « {label} » est définie plusieurs fois.",
              { label },
            ),
          );
        } else {
          state.subcommands.add(key);
        }
        let cmdMeta = state.subcommandNamesByCmd.get(trigger.command);
        if (!cmdMeta) {
          cmdMeta = {
            subs: new Set(),
            groups: new Set(),
            groupSubs: new Map(),
            availability: commandPlacementKey(trigger),
          };
          state.subcommandNamesByCmd.set(trigger.command, cmdMeta);
        } else if (cmdMeta.availability !== commandPlacementKey(trigger)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            label,
            say(
              'Every subcommand of "/{command}" must be available in the same places.',
              "Toutes les sous-commandes de « /{command} » doivent être disponibles aux mêmes endroits.",
              { command: trigger.command },
            ),
          );
        }
        if (!group) {
          if (cmdMeta.groups.has(trigger.subcommand)) {
            v.push(
              "error",
              "structure",
              blockId,
              label,
              say(
                'Subcommand "{subcommand}" conflicts with a group on "/{command}".',
                "La sous-commande « {subcommand} » porte le même nom qu'un groupe de « /{command} ».",
                { subcommand: trigger.subcommand, command: trigger.command },
              ),
            );
          }
          cmdMeta.subs.add(trigger.subcommand);
          if (cmdMeta.subs.size + cmdMeta.groups.size > DISCORD_LIMITS.MAX_OPTIONS) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              label,
              say(
                'Command "/{command}" exceeds 25 subcommands/groups.',
                "La commande « /{command} » dépasse 25 sous-commandes et groupes.",
                { command: trigger.command },
              ),
            );
          }
        } else {
          if (cmdMeta.subs.has(group)) {
            v.push(
              "error",
              "structure",
              blockId,
              label,
              say(
                'Group "{group}" conflicts with a subcommand on "/{command}".',
                "Le groupe « {group} » porte le même nom qu'une sous-commande de « /{command} ».",
                { group, command: trigger.command },
              ),
            );
          }
          cmdMeta.groups.add(group);
          const count = (cmdMeta.groupSubs.get(group) ?? 0) + 1;
          cmdMeta.groupSubs.set(group, count);
          if (
            cmdMeta.subs.size + cmdMeta.groups.size > DISCORD_LIMITS.MAX_OPTIONS ||
            count > DISCORD_LIMITS.MAX_OPTIONS
          ) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              label,
              say(
                'Command "/{command}" exceeds 25 subcommands/groups.',
                "La commande « /{command} » dépasse 25 sous-commandes et groupes.",
                { command: trigger.command },
              ),
            );
          }
        }
      }
      validateOptions(v, trigger.options, node.optionBlockIds, label);
      break;
    }
    case "user_command": {
      validateCommandAvailability(trigger);
      const trimmed = trigger.name.trim();
      if (!trimmed || charLen(trimmed) > DISCORD_LIMITS.MAX_NAME_LEN) {
        v.push(
          "error",
          trimmed ? "discord_limit" : "missing_value",
          blockId,
          label,
          say(
            "Menu command name must be 1–32 characters.",
            "Le nom d'une commande de menu doit faire 1 à 32 caractères.",
          ),
        );
      } else if (state.userCommands.has(trimmed)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            'User menu command "{trimmed}" is defined more than once.',
            "La commande de menu de membre « {trimmed} » est définie plusieurs fois.",
            { trimmed },
          ),
        );
      } else {
        state.userCommands.add(trimmed);
      }
      if (state.userCommands.size > DISCORD_LIMITS.MAX_CONTEXT_COMMANDS) {
        v.push(
          "error",
          "discord_limit",
          blockId,
          label,
          say(
            "Discord allows at most {max_context_commands} user menu commands.",
            "Discord accepte au plus {max_context_commands} commandes de menu de membre.",
            { max_context_commands: DISCORD_LIMITS.MAX_CONTEXT_COMMANDS },
          ),
        );
      }
      break;
    }
    case "message_command": {
      validateCommandAvailability(trigger);
      const trimmed = trigger.name.trim();
      if (!trimmed || charLen(trimmed) > DISCORD_LIMITS.MAX_NAME_LEN) {
        v.push(
          "error",
          trimmed ? "discord_limit" : "missing_value",
          blockId,
          label,
          say(
            "Menu command name must be 1–32 characters.",
            "Le nom d'une commande de menu doit faire 1 à 32 caractères.",
          ),
        );
      } else if (state.messageCommands.has(trimmed)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            'Message menu command "{trimmed}" is defined more than once.',
            "La commande de menu de message « {trimmed} » est définie plusieurs fois.",
            { trimmed },
          ),
        );
      } else {
        state.messageCommands.add(trimmed);
      }
      if (state.messageCommands.size > DISCORD_LIMITS.MAX_CONTEXT_COMMANDS) {
        v.push(
          "error",
          "discord_limit",
          blockId,
          label,
          say(
            "Discord allows at most {max_context_commands} message menu commands.",
            "Discord accepte au plus {max_context_commands} commandes de menu de message.",
            { max_context_commands: DISCORD_LIMITS.MAX_CONTEXT_COMMANDS },
          ),
        );
      }
      break;
    }
    case "modal_submit":
      if (!isValidComponentId(trigger.id)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          componentIdProblem(trigger.id, say("Modal ID", "ID du formulaire")),
        );
      } else if (state.modals.has(trigger.id)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            'Modal "{triggerId}" is defined more than once.',
            "Le formulaire « {triggerId} » est défini plusieurs fois.",
            { triggerId: trigger.id },
          ),
        );
      } else {
        state.modals.add(trigger.id);
      }
      break;
    case "button_click":
      if (!isValidComponentId(trigger.id)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          componentIdProblem(trigger.id, say("Button ID", "ID du bouton")),
        );
      } else if (state.buttons.has(trigger.id)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            'Button "{triggerId}" is defined more than once.',
            "Le bouton « {triggerId} » est défini plusieurs fois.",
            { triggerId: trigger.id },
          ),
        );
      } else {
        state.buttons.add(trigger.id);
      }
      break;
    case "select_menu":
      if (!isValidComponentId(trigger.id)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          componentIdProblem(trigger.id, say("Select menu ID", "ID du menu de choix")),
        );
      } else if (state.selects.has(trigger.id)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            'Select menu "{triggerId}" is defined more than once.',
            "Le menu de choix « {triggerId} » est défini plusieurs fois.",
            { triggerId: trigger.id },
          ),
        );
      } else {
        state.selects.add(trigger.id);
      }
      break;
    case "message_contains": {
      const len = charLen(trigger.pattern);
      if (len === 0 || !trigger.pattern.trim() || len > DISCORD_LIMITS.MAX_PATTERN_LEN) {
        v.push(
          "error",
          trigger.pattern.trim() ? "discord_limit" : "missing_value",
          blockId,
          label,
          say(
            "Searched text must be 1–200 characters.",
            "Le texte cherché doit faire 1 à 200 caractères.",
          ),
        );
      }
      break;
    }
    case "reaction_add":
    case "reaction_remove":
      if (trigger.emoji && !isValidDiscordEmoji(trigger.emoji)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            '"{emoji}" is not a valid unicode emoji or custom name:id emoji.',
            "« {emoji} » n'est ni un emoji Unicode valide ni un emoji personnalisé nom:id.",
            { emoji: trigger.emoji },
          ),
        );
      }
      if (trigger.message_id && !isValidSnowflakeId(trigger.message_id)) {
        v.push(
          "error",
          "id",
          blockId,
          label,
          say(
            '"{message_id}" is not a valid Discord message ID (17–20 digits).',
            "« {message_id} » n'est pas un ID de message Discord valide (17 à 20 chiffres).",
            { message_id: trigger.message_id },
          ),
        );
      }
      break;
    case "voice_join":
    case "voice_leave":
    case "voice_move":
      if (trigger.channel_id && !isValidSnowflakeId(trigger.channel_id)) {
        v.push(
          "error",
          "id",
          blockId,
          label,
          say(
            '"{channel_id}" is not a valid Discord channel ID (17–20 digits).',
            "« {channel_id} » n'est pas un ID de salon Discord valide (17 à 20 chiffres).",
            { channel_id: trigger.channel_id },
          ),
        );
      }
      break;
    case "automod_execution":
      if (trigger.rule_id && !isValidSnowflakeId(trigger.rule_id)) {
        v.push(
          "error",
          "id",
          blockId,
          label,
          say(
            '"{rule_id}" is not a valid AutoMod rule ID (17–20 digits).',
            "« {rule_id} » n'est pas un ID de règle AutoMod valide (17 à 20 chiffres).",
            { rule_id: trigger.rule_id },
          ),
        );
      }
      break;
    case "schedule": {
      const mult = trigger.unit === "minutes" ? 60 : trigger.unit === "hours" ? 3600 : 86400;
      const totalSeconds = trigger.interval * mult;
      if (
        trigger.interval <= 0 ||
        totalSeconds < 60 ||
        totalSeconds > DISCORD_LIMITS.MAX_SCHEDULE_SECONDS
      ) {
        v.push(
          "error",
          "discord_limit",
          blockId,
          label,
          say(
            "Scheduled triggers must run every 1 minute to 30 days.",
            "Un déclencheur programmé doit s'exécuter toutes les 1 minute à 30 jours.",
          ),
        );
      }
      countSchedule();
      break;
    }
    case "at_time":
      if (!Number.isSafeInteger(trigger.timestamp) || trigger.timestamp <= 0) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            "The scheduled Unix timestamp must be a positive whole number.",
            "La date Unix programmée doit être un nombre entier positif.",
          ),
        );
      }
      countSchedule();
      break;
    case "calendar": {
      const { hour, minute, timezone, repeat } = trigger;
      if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            "The time must be between 00:00 and 23:59.",
            "L'heure doit être entre 00:00 et 23:59.",
          ),
        );
      }
      if (!isTimezone(timezone)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            '"{timezone}" is not a time zone. Use a name such as Europe/Paris.',
            "« {timezone} » n'est pas un fuseau horaire. Utilisez un nom comme Europe/Paris.",
            { timezone },
          ),
        );
      }
      if (repeat.type === "weekly" && repeat.days.length === 0) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say("Tick at least one day of the week.", "Cochez au moins un jour de la semaine."),
        );
      }
      if (repeat.type === "monthly" && (repeat.day < 1 || repeat.day > 31)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            "The day of the month must be between 1 and 31.",
            "Le jour du mois doit être entre 1 et 31.",
          ),
        );
      }
      countSchedule();
      break;
    }
    case "rss_item": {
      countSchedule();
      if (
        validateHttpUrlTemplate(trigger.url) ||
        /[{}#]/.test(trigger.url) ||
        state.feeds.has(trigger.url)
      ) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            "Use a unique, static public HTTPS feed URL without a fragment.",
            "Utilisez une URL de flux HTTPS publique, fixe et unique, sans fragment.",
          ),
        );
      }
      state.feeds.add(trigger.url);
      break;
    }
    case "custom_event":
      if (!isValidDiscordName(trigger.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            'Custom event name "{triggerName}" must be 1–32 lowercase letters, digits, "-" or "_".',
            "Le nom d'événement personnalisé « {triggerName} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
            { triggerName: trigger.name },
          ),
        );
      }
      break;
    case "autocomplete":
      validateAutocomplete(v, trigger, blockId, label, state.autocompletes);
      break;
    case "on_error":
      if (state.handlesErrors) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            "A bot can have only one trigger for failed runs.",
            "Un bot ne peut avoir qu'un déclencheur pour les exécutions échouées.",
          ),
        );
      }
      state.handlesErrors = true;
      break;
    case "webhook_received": {
      if (!isValidDiscordName(trigger.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            'Webhook name "{triggerName}" must be 1–32 lowercase letters, digits, "-" or "_".',
            "Le nom de webhook « {triggerName} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
            { triggerName: trigger.name },
          ),
        );
      } else if (state.webhooks.has(trigger.name)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          say(
            'Incoming webhook "{triggerName}" is defined more than once.',
            "Le webhook reçu « {triggerName} » est défini plusieurs fois.",
            { triggerName: trigger.name },
          ),
        );
      } else {
        state.webhooks.add(trigger.name);
        if (state.webhooks.size > DISCORD_LIMITS.MAX_WEBHOOKS) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            label,
            say(
              "A bot can have at most {max_webhooks} incoming webhooks.",
              "Un bot peut avoir au plus {max_webhooks} webhooks reçus.",
              { max_webhooks: DISCORD_LIMITS.MAX_WEBHOOKS },
            ),
          );
        }
      }
      const algo = trigger.signature_algorithm ?? "none";
      const sigHeader = (trigger.signature_header ?? "").trim();
      if (algo !== "none" && (!sigHeader || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(sigHeader))) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            "Enter a valid HTTP header name (for example x-hub-signature-256) for HMAC verification.",
            "Saisissez un nom d'en-tête HTTP valide (par exemple x-hub-signature-256) pour la vérification HMAC.",
          ),
        );
      }
      const tsHeader = (trigger.timestamp_header ?? "").trim();
      if (
        algo === "hmac_sha256_timestamp" &&
        tsHeader &&
        !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(tsHeader)
      ) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          say(
            'Timestamp header "{tsHeader}" is not a valid HTTP header name.',
            "L'en-tête d'horodatage « {tsHeader} » n'est pas un nom d'en-tête HTTP valide.",
            { tsHeader },
          ),
        );
      }
      break;
    }
    default:
      break;
  }

  if (handler.actions.length === 0) {
    v.push(
      "error",
      "missing_value",
      blockId,
      label,
      say(
        "This trigger needs at least one action.",
        "Ce déclencheur a besoin d'au moins une action.",
      ),
    );
  }
}

/**
 * Checks the workspace against Discord's limits and the runtime's rules. `text` holds
 * the interface's words for the checks made on the canvas itself; the rest of the
 * messages describe blocks and stay as they are.
 */
/** What Discord would refuse, or show twice, in the translations of the commands. */
/** Points the first block that sends an image at what keeps the bot from drawing it. */
function validateCanvases(v: Validator, workspace: Blockly.Workspace): void {
  const copy = translated(CANVAS_COPY, "canvas", blockLocale());
  const blocks = canvasBlocks(workspace).filter((block) => block.isEnabled());
  for (const canvas of botCanvases(workspace)) {
    const block = blocks.find((entry) => entry.getFieldValue("CANVAS") === canvas.id);
    const [problem] = block ? canvasProblems(canvas) : [];
    if (block && problem) {
      v.push(
        "error",
        "structure",
        block.id,
        copy.issueTag,
        copy.issue(canvas.name, canvasProblemText(problem, canvas, copy)),
      );
    }
  }
}

function validateTranslations(
  v: Validator,
  workspace: Blockly.Workspace,
  copy: AppCopy["editor"]["translations"],
): void {
  const appLocale = blockLocale();
  const commands = listTranslatableCommands(workspace);
  const texts = commands.flatMap((command) => command.groups.flatMap((group) => group.texts));
  const report = (
    severity: IssueSeverity,
    blockId: string,
    text: TranslatableText,
    locale: string,
    problem: string,
  ) => {
    const language = languageName(locale, appLocale);
    v.push(
      severity,
      "compatibility",
      blockId,
      copy.tag,
      copy.issue(text.original, language, problem),
    );
  };
  for (const text of texts) {
    const [first, ...others] = text.blocks;
    for (const [locale, translation] of Object.entries(text.localizations)) {
      const problem = translationProblem(text.rule, translation);
      if (!DISCORD_LOCALES.includes(locale)) {
        report("error", first.id, text, locale, copy.problems.unknownLocale);
      } else if (problem) {
        report("error", first.id, text, locale, translationProblemText(problem, copy));
      }
      for (const block of others) {
        const other = blockTranslations(block, text.part)[locale];
        if (other && other !== translation) {
          report("error", block.id, text, locale, copy.problems.conflict(translation, other));
        }
      }
    }
  }
  for (const locale of translatedLocales(texts)) {
    const clashes = clashingTexts(texts, locale);
    for (const text of texts.filter(({ key }) => clashes.has(key))) {
      report("warning", text.blocks[0].id, text, locale, copy.problems.clash);
    }
  }
}

export function validateWorkspace(
  workspace: Blockly.Workspace,
  editorText: AppCopy["editor"] = APP_COPY.en.editor,
): EditorIssue[] {
  const { issues: text, variables } = editorText;
  const v = new Validator();

  for (const block of workspace.getTopBlocks(true)) {
    if (!block.isEnabled() || block.isShadow()) {
      continue;
    }
    if (!TRIGGER_BLOCK_TYPES.has(block.type) && block.type !== "subflow_def") {
      v.push("warning", "structure", block.id, text.unattachedTag, text.unattachedMessage);
    }
  }
  for (const { blockId, message } of valueWarnings(workspace, text)) {
    v.push("warning", "compatibility", blockId, text.typeTag, message);
  }
  for (const blockId of endlessLoops(workspace)) {
    v.push("warning", "structure", blockId, text.loopTag, text.endlessLoop);
  }
  for (const { blockId, message } of unavailableVariables(
    workspace,
    variables.problems,
    blockLocale(),
  )) {
    v.push("warning", "missing_value", blockId, variables.tag, message);
  }

  validateTranslations(v, workspace, editorText.translations);
  validateCanvases(v, workspace);

  let program: Program;
  let map: { handlers: HandlerNode[]; subflows?: SubflowNode[] };
  try {
    ({ program, map } = generateProgramWithMap(workspace));
  } catch (error) {
    if (error instanceof GenerateError) {
      v.push("error", "missing_value", error.blockId, text.incompleteTag, error.message);
      return v.issues;
    }
    throw error;
  }

  const subflows = program.subflows ?? [];
  const feedUrls = new Set(
    program.handlers.flatMap((h) => (h.trigger.type === "rss_item" ? [h.trigger.url] : [])),
  );
  const customEventNames = new Set(
    program.handlers.flatMap((handler) =>
      handler.trigger.type === "custom_event" ? [handler.trigger.name] : [],
    ),
  );
  const subflowNodes = map.subflows ?? [];
  if (subflows.length > DISCORD_LIMITS.MAX_SUBFLOWS && subflowNodes[DISCORD_LIMITS.MAX_SUBFLOWS]) {
    v.push(
      "error",
      "discord_limit",
      subflowNodes[DISCORD_LIMITS.MAX_SUBFLOWS].defBlockId,
      say('Subflow "{value}"', "Sous-flux « {value} »", {
        value: subflows[DISCORD_LIMITS.MAX_SUBFLOWS]?.name || "?",
      }),
      say(
        "A bot can have at most {max_subflows} subflows.",
        "Un bot peut avoir au plus {max_subflows} sous-flux.",
        { max_subflows: DISCORD_LIMITS.MAX_SUBFLOWS },
      ),
    );
  }

  const subflowsByName = new Map<string, SubflowEntry>();
  for (let i = 0; i < subflows.length; i += 1) {
    const subflow = subflows[i];
    const node = subflowNodes[i];
    if (!node) {
      continue;
    }
    const label = say('Subflow "{value}"', "Sous-flux « {value} »", { value: subflow.name || "?" });
    if (!isValidDiscordName(subflow.name)) {
      v.push(
        "error",
        "missing_value",
        node.defBlockId,
        label,
        say(
          'Subflow name "{subflowName}" must be 1–32 lowercase letters, digits, "-" or "_".',
          "Le nom de sous-flux « {subflowName} » doit faire 1 à 32 lettres minuscules, chiffres, « - » ou « _ ».",
          { subflowName: subflow.name },
        ),
      );
    } else if (subflowsByName.has(subflow.name)) {
      v.push(
        "error",
        "structure",
        node.defBlockId,
        label,
        say(
          'Subflow "{subflowName}" is defined more than once.',
          "Le sous-flux « {subflowName} » est défini plusieurs fois.",
          { subflowName: subflow.name },
        ),
      );
    } else {
      subflowsByName.set(subflow.name, { subflow, node });
    }
    if (subflow.actions.length === 0) {
      v.push(
        "error",
        "missing_value",
        node.defBlockId,
        label,
        say(
          "This subflow needs at least one action.",
          "Ce sous-flux a besoin d'au moins une action.",
        ),
      );
    }
  }

  for (let i = 0; i < subflows.length; i += 1) {
    const subflow = subflows[i];
    const node = subflowNodes[i];
    if (!node) {
      continue;
    }
    validateStatementList(
      v,
      subflow.actions,
      node.actions,
      null,
      say('Subflow "{value}"', "Sous-flux « {value} »", { value: subflow.name || "?" }),
      0,
      {
        steps: 0,
        loopDepth: 0,
        canShowModal: true,
        subflowStack: subflow.name ? [subflow.name] : [],
        feedUrls,
        customEventNames,
      },
      subflowsByName,
    );
  }

  const triggerState = {
    slashCommands: new Set<string>(),
    subcommands: new Set<string>(),
    subcommandNamesByCmd: new Map<
      string,
      {
        subs: Set<string>;
        groups: Set<string>;
        groupSubs: Map<string, number>;
        availability: string;
      }
    >(),
    userCommands: new Set<string>(),
    messageCommands: new Set<string>(),
    buttons: new Set<string>(),
    selects: new Set<string>(),
    modals: new Set<string>(),
    schedulesCount: 0,
    handlesErrors: false,
    autocompletes: new Set<string>(),
    feeds: new Set<string>(),
    webhooks: new Set<string>(),
  };

  for (let i = 0; i < program.handlers.length; i += 1) {
    const handler = program.handlers[i];
    const node = map.handlers[i];
    if (!node) {
      continue;
    }
    const label = triggerSummary(handler.trigger);
    if (i >= DISCORD_LIMITS.MAX_HANDLERS) {
      v.push(
        "error",
        "discord_limit",
        node.triggerBlockId,
        label,
        say(
          "A bot can have at most {max_handlers} triggers.",
          "Un bot peut avoir au plus {max_handlers} déclencheurs.",
          { max_handlers: DISCORD_LIMITS.MAX_HANDLERS },
        ),
      );
    }
    v.options = commandOptions(program.handlers, handler.trigger);
    validateTrigger(v, handler, node, triggerState);
    validateStatementList(
      v,
      handler.actions,
      node.actions,
      handler.trigger,
      label,
      0,
      {
        steps: 0,
        loopDepth: 0,
        canShowModal:
          INTERACTION_TRIGGERS.has(handler.trigger.type) && handler.trigger.type !== "modal_submit",
        subflowStack: [],
        feedUrls,
        customEventNames,
      },
      subflowsByName,
    );
  }

  const commandCount = triggerState.slashCommands.size + triggerState.subcommandNamesByCmd.size;
  if (commandCount > DISCORD_LIMITS.MAX_COMMANDS) {
    const lastSlashNode = map.handlers
      .filter((_, idx) => {
        const t = program.handlers[idx]?.trigger.type;
        return t === "slash_command" || t === "slash_subcommand";
      })
      .at(-1);
    if (lastSlashNode) {
      v.push(
        "error",
        "discord_limit",
        lastSlashNode.triggerBlockId,
        triggerSummary(program.handlers[map.handlers.indexOf(lastSlashNode)].trigger),
        say(
          "Discord allows at most {max_commands} slash commands per bot.",
          "Discord accepte au plus {max_commands} commandes slash par bot.",
          { max_commands: DISCORD_LIMITS.MAX_COMMANDS },
        ),
      );
    }
  }

  return v.issues;
}
