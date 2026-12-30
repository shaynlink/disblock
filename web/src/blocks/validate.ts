import type * as Blockly from "blockly";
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
import { MAX_PAGE_ITEMS, RESERVED_ID_PREFIX } from "./ownButtons.ts";
import { blockLocale } from "./blocks.ts";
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
    ? `${what} cannot start with "${RESERVED_ID_PREFIX}": Disblock keeps it for its own buttons.`
    : `${what} must be 1–100 characters.`;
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
      this.push("error", "missing_value", blockId, triggerLabel, `${field} cannot be empty.`);
      return;
    }
    if (charLen(value) > max) {
      this.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        `${field} exceeds Discord's ${max}-character limit (${charLen(value)}/${max}).`,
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
        `${field} exceeds Discord's ${max}-character limit (${charLen(value)}/${max}).`,
      );
    }
  }

  checkIdOrTemplate(value: string, label: string, blockId: string, triggerLabel: string): void {
    const trimmed = value.trim();
    if (!trimmed) {
      this.push("error", "missing_value", blockId, triggerLabel, `${label} cannot be empty.`);
      return;
    }
    if (charLen(trimmed) > DISCORD_LIMITS.MAX_ID_TEMPLATE_LEN) {
      this.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        `${label} cannot exceed ${DISCORD_LIMITS.MAX_ID_TEMPLATE_LEN} characters.`,
      );
      return;
    }
    if (!trimmed.includes("{") && !trimmed.includes("}") && !isValidSnowflakeId(trimmed)) {
      this.push(
        "error",
        "id",
        blockId,
        triggerLabel,
        `"${trimmed}" is not a valid Discord snowflake ID (17–20 digits) or {placeholder}.`,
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
      `Discord allows at most ${DISCORD_LIMITS.MAX_OPTIONS} options per command.`,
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
        `Option name "${opt.name}" must be 1–32 lowercase letters, digits, "-" or "_".`,
      );
    } else if (seenNames.has(opt.name)) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        `Option "${opt.name}" is defined more than once.`,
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
        `Option "${opt.name || "?"}" description must be 1–100 characters.`,
      );
    }

    if (opt.required && optionalSeen) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        `Required option "${opt.name}" must come before optional options.`,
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
      `Option "${opt.name}" supports choices only for text, integer, or decimal kinds.`,
    );
  }
  if (choices.length > 0 && autocomplete.length > 0) {
    v.push(
      "error",
      "structure",
      blockId,
      triggerLabel,
      `Option "${opt.name}" cannot use both fixed choices and autocomplete suggestions.`,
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
      `Option "${opt.name}" can have at most ${DISCORD_LIMITS.MAX_CHOICES} choices.`,
    );
  }

  for (const choice of choices) {
    if (!choice.name.trim() || charLen(choice.name) > DISCORD_LIMITS.MAX_CHOICE_NAME_LEN) {
      v.push(
        "error",
        "missing_value",
        blockId,
        triggerLabel,
        `Option "${opt.name}" has an invalid choice label "${choice.name}".`,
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
      `Min/max value on "${opt.name}" only applies to integer or decimal options.`,
    );
  }
  if (hasLengthBounds && opt.kind !== "string") {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      `Min/max length on "${opt.name}" only applies to text options.`,
    );
  }
  if ((opt.channel_types?.length ?? 0) > 0 && opt.kind !== "channel") {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      `Channel type filters on "${opt.name}" only apply to channel options.`,
    );
  }
  if ((opt.file_types?.length ?? 0) > 0 && opt.kind !== "attachment") {
    v.push(
      "error",
      "compatibility",
      blockId,
      triggerLabel,
      `Attachment file types on "${opt.name}" only apply to attachment options.`,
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
        `Option "${opt.name}" has an invalid minimum integer value.`,
      );
    }
    if (opt.max_value !== undefined && max === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        `Option "${opt.name}" has an invalid maximum integer value.`,
      );
    }
    if (min !== null && max !== null && min > max) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        `Option "${opt.name}" minimum value exceeds its maximum.`,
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
        `Option "${opt.name}" has an invalid minimum decimal value.`,
      );
    }
    if (opt.max_value !== undefined && max === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        `Option "${opt.name}" has an invalid maximum decimal value.`,
      );
    }
    if (min !== null && max !== null && min > max) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        `Option "${opt.name}" minimum value exceeds its maximum.`,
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
        `Option "${opt.name}" min length must be 0–6000.`,
      );
    }
    if (opt.max_length !== undefined && max === null) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        `Option "${opt.name}" max length must be 1–6000.`,
      );
    }
    if (min !== null && max !== null && min > max) {
      v.push(
        "error",
        "structure",
        blockId,
        triggerLabel,
        `Option "${opt.name}" min length exceeds max length.`,
      );
    }
  } else if (opt.kind === "attachment" && opt.file_types) {
    if (opt.file_types.length > DISCORD_LIMITS.MAX_ATTACHMENT_FILE_TYPES) {
      v.push(
        "error",
        "discord_limit",
        blockId,
        triggerLabel,
        `Option "${opt.name}" allows at most ${DISCORD_LIMITS.MAX_ATTACHMENT_FILE_TYPES} attachment types.`,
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
          `Option "${opt.name}" has invalid or duplicate file filter "${raw}".`,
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
      `Option "${opt.name}" has an empty choice value.`,
    );
    return;
  }
  if (opt.kind === "string" && charLen(value) > DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN) {
    v.push(
      "error",
      "discord_limit",
      blockId,
      triggerLabel,
      `Choice value "${value}" exceeds ${DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN} characters.`,
    );
  } else if (opt.kind === "integer" && !/^-?\d+$/.test(trimmed)) {
    v.push(
      "error",
      "structure",
      blockId,
      triggerLabel,
      `Choice value "${value}" must be a whole integer.`,
    );
  } else if (opt.kind === "number" && !Number.isFinite(Number(trimmed))) {
    v.push(
      "error",
      "structure",
      blockId,
      triggerLabel,
      `Choice value "${value}" must be a valid number.`,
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
      `Discord allows at most ${DISCORD_LIMITS.MAX_EMBEDS} embeds per message.`,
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
      "Embed title",
      embedBlockId,
      triggerLabel,
    );
    v.checkOptionalText(
      embed.description,
      DISCORD_LIMITS.MAX_EMBED_DESCRIPTION_LEN,
      "Embed description",
      embedBlockId,
      triggerLabel,
    );
    if (embed.color && !isValidHexColor(embed.color)) {
      v.push(
        "error",
        "structure",
        embedBlockId,
        triggerLabel,
        `"${embed.color}" is not a valid hex color like #5865F2.`,
      );
    }
    if (embed.url !== undefined && !isValidHttpUrl(embed.url)) {
      v.push(
        "error",
        "structure",
        node?.titleUrlBlockId ?? embedBlockId,
        triggerLabel,
        "Embed title URL must start with http:// or https://.",
      );
    }
    if (embed.thumbnail_url !== undefined && !isValidHttpUrl(embed.thumbnail_url)) {
      v.push(
        "error",
        "structure",
        node?.thumbnailBlockId ?? embedBlockId,
        triggerLabel,
        "Thumbnail URL must start with http:// or https://.",
      );
    }
    if (embed.image_url !== undefined && !isValidHttpUrl(embed.image_url)) {
      v.push(
        "error",
        "structure",
        node?.imageBlockId ?? embedBlockId,
        triggerLabel,
        "Image URL must start with http:// or https://.",
      );
    }
    if (embed.author) {
      const authorBlockId = node?.authorBlockId ?? embedBlockId;
      v.checkRequiredText(
        embed.author.name,
        DISCORD_LIMITS.MAX_EMBED_AUTHOR_NAME_LEN,
        "Embed author name",
        authorBlockId,
        triggerLabel,
      );
      if (embed.author.url && !isValidHttpUrl(embed.author.url)) {
        v.push(
          "error",
          "structure",
          authorBlockId,
          triggerLabel,
          "Author link URL must start with http:// or https://.",
        );
      }
      if (embed.author.icon_url && !isValidHttpUrl(embed.author.icon_url)) {
        v.push(
          "error",
          "structure",
          authorBlockId,
          triggerLabel,
          "Author icon URL must start with http:// or https://.",
        );
      }
    }
    if (embed.footer) {
      const footerBlockId = node?.footerBlockId ?? embedBlockId;
      v.checkRequiredText(
        embed.footer.text,
        DISCORD_LIMITS.MAX_EMBED_FOOTER_TEXT_LEN,
        "Embed footer text",
        footerBlockId,
        triggerLabel,
      );
      if (embed.footer.icon_url && !isValidHttpUrl(embed.footer.icon_url)) {
        v.push(
          "error",
          "structure",
          footerBlockId,
          triggerLabel,
          "Footer icon URL must start with http:// or https://.",
        );
      }
    }
    if (embed.fields.length > DISCORD_LIMITS.MAX_EMBED_FIELDS) {
      v.push(
        "error",
        "discord_limit",
        node?.fieldBlockIds[DISCORD_LIMITS.MAX_EMBED_FIELDS] ?? embedBlockId,
        triggerLabel,
        `An embed can have at most ${DISCORD_LIMITS.MAX_EMBED_FIELDS} fields.`,
      );
    }
    for (let f = 0; f < embed.fields.length; f += 1) {
      const field = embed.fields[f];
      const fieldBlockId = node?.fieldBlockIds[f] ?? embedBlockId;
      v.checkRequiredText(
        field.name,
        DISCORD_LIMITS.MAX_EMBED_FIELD_NAME_LEN,
        "Embed field name",
        fieldBlockId,
        triggerLabel,
      );
      v.checkRequiredText(
        field.value,
        DISCORD_LIMITS.MAX_EMBED_FIELD_VALUE_LEN,
        "Embed field value",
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
        "An embed needs a title, description, author, footer, image, or field.",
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
        `Embed text exceeds Discord's ${DISCORD_LIMITS.MAX_EMBED_TOTAL_LEN}-character limit per message.`,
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
    "Button label",
    btnBlockId,
    triggerLabel,
  );
  if (btn.emoji && !isEmojiOrTemplate(btn.emoji)) {
    v.push(
      "error",
      "structure",
      btnBlockId,
      triggerLabel,
      `"${btn.emoji}" is not a valid Discord emoji.`,
    );
  }
  if (!btn.label?.trim() && !btn.emoji?.trim()) {
    v.push(
      "error",
      "missing_value",
      btnBlockId,
      triggerLabel,
      "A button needs a label or an emoji.",
    );
  }
  if (btn.type === "action") {
    if (!isValidComponentId(btn.id)) {
      v.push(
        "error",
        "missing_value",
        btnBlockId,
        triggerLabel,
        componentIdProblem(btn.id, "Button ID"),
      );
    } else if (seenIds.has(btn.id)) {
      v.push(
        "error",
        "structure",
        btnBlockId,
        triggerLabel,
        `Component ID "${btn.id}" is duplicated in this message.`,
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
      "Link button URL must start with http:// or https:// (max 512 chars).",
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
    v.push(
      "error",
      "missing_value",
      imageBlockId,
      triggerLabel,
      "An image needs a URL starting with http:// or https://.",
    );
  } else if (image.url.includes("{")) {
    v.checkOptionalText(
      image.url,
      DISCORD_LIMITS.MAX_URL_LEN,
      "Image URL",
      imageBlockId,
      triggerLabel,
    );
  } else if (!isValidHttpUrl(image.url)) {
    v.push(
      "error",
      "structure",
      imageBlockId,
      triggerLabel,
      "Image URL must start with http:// or https://.",
    );
  }
  v.checkOptionalText(
    image.description,
    DISCORD_LIMITS.MAX_IMAGE_DESCRIPTION_LEN,
    "Image description",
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
      "Text",
      rowBlockId,
      triggerLabel,
    );
  } else if (row.type === "section") {
    v.checkRequiredText(
      row.content,
      DISCORD_LIMITS.MAX_MESSAGE_LEN,
      "Section text",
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
        `A gallery needs 1 to ${DISCORD_LIMITS.MAX_GALLERY_IMAGES} images.`,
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
        "A container needs at least one component.",
      );
    }
    if (row.color && !isValidHexColor(row.color)) {
      v.push(
        "error",
        "structure",
        rowBlockId,
        triggerLabel,
        `"${row.color}" is not a valid hex color like #5865F2.`,
      );
    }
    row.components.forEach((child, index) => {
      if (child.type === "container") {
        v.push(
          "error",
          "structure",
          node?.children?.[index]?.blockId ?? rowBlockId,
          triggerLabel,
          "A container cannot hold another container.",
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
        `A button row must have 1 to ${DISCORD_LIMITS.MAX_ROW_BUTTONS} buttons.`,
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
        componentIdProblem(row.id, "Select menu ID"),
      );
    } else if (seenIds.has(row.id)) {
      v.push(
        "error",
        "structure",
        rowBlockId,
        triggerLabel,
        `Component ID "${row.id}" is duplicated in this message.`,
      );
    } else {
      seenIds.add(row.id);
    }
    v.checkOptionalText(
      row.placeholder,
      DISCORD_LIMITS.MAX_SELECT_PLACEHOLDER_LEN,
      "Select placeholder",
      rowBlockId,
      triggerLabel,
    );

    if (row.options.length === 0 || row.options.length > DISCORD_LIMITS.MAX_SELECT_OPTIONS) {
      v.push(
        "error",
        "discord_limit",
        rowBlockId,
        triggerLabel,
        `A select menu needs 1 to ${DISCORD_LIMITS.MAX_SELECT_OPTIONS} options.`,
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
        `Select min/max choices (${min}..${max}) must fit within 1..${Math.max(1, row.options.length)}.`,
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
        "Select option label",
        optBlockId,
        triggerLabel,
      );
      v.checkRequiredText(
        option.value,
        DISCORD_LIMITS.MAX_SELECT_OPTION_VALUE_LEN,
        "Select option value",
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
            `Select option value "${option.value}" is duplicated.`,
          );
        } else {
          seenValues.add(option.value);
        }
      }
      v.checkOptionalText(
        option.description,
        DISCORD_LIMITS.MAX_SELECT_OPTION_DESCRIPTION_LEN,
        "Select option description",
        optBlockId,
        triggerLabel,
      );
      if (option.emoji && !isEmojiOrTemplate(option.emoji)) {
        v.push(
          "error",
          "structure",
          optBlockId,
          triggerLabel,
          `"${option.emoji}" is not a valid Discord emoji.`,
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
        "More select options are marked default than max choices allow.",
      );
    }
  } else if (row.type === "entity_select_menu") {
    if (!isValidComponentId(row.id)) {
      v.push(
        "error",
        "missing_value",
        rowBlockId,
        triggerLabel,
        componentIdProblem(row.id, "Entity select menu ID"),
      );
    } else if (seenIds.has(row.id)) {
      v.push(
        "error",
        "structure",
        rowBlockId,
        triggerLabel,
        `Component ID "${row.id}" is duplicated in this message.`,
      );
    } else {
      seenIds.add(row.id);
    }
    v.checkOptionalText(
      row.placeholder,
      DISCORD_LIMITS.MAX_SELECT_PLACEHOLDER_LEN,
      "Select placeholder",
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
        `Entity select min/max (${min}..${max}) must be within 1..25.`,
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
        "Layout blocks (text, section, gallery, separator, container) cannot be in the same message as an embed or a poll: Discord refuses it. Move what the embed says into a container, or remove the layout blocks.",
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
        `Discord allows at most ${DISCORD_LIMITS.MAX_LAYOUT_COMPONENTS} components per message, counting its text, its files, each button and what containers and sections hold (${size.components}/${DISCORD_LIMITS.MAX_LAYOUT_COMPONENTS}).`,
      );
    }
    if (size.characters > DISCORD_LIMITS.MAX_LAYOUT_TEXT_LEN) {
      v.push(
        "error",
        "discord_limit",
        layoutBlockId,
        triggerLabel,
        `The texts of one message can total at most ${DISCORD_LIMITS.MAX_LAYOUT_TEXT_LEN} characters (${size.characters}/${DISCORD_LIMITS.MAX_LAYOUT_TEXT_LEN}).`,
      );
    }
  } else if (components.length > DISCORD_LIMITS.MAX_COMPONENT_ROWS) {
    const overflowNode = componentNodes?.[DISCORD_LIMITS.MAX_COMPONENT_ROWS];
    v.push(
      "error",
      "discord_limit",
      overflowNode?.blockId ?? blockId,
      triggerLabel,
      `Discord allows at most ${DISCORD_LIMITS.MAX_COMPONENT_ROWS} component rows per message.`,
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
    "Poll question",
    pollBlockId,
    triggerLabel,
  );
  if (poll.answers.length === 0 || poll.answers.length > DISCORD_LIMITS.MAX_POLL_ANSWERS) {
    v.push(
      "error",
      "discord_limit",
      pollBlockId,
      triggerLabel,
      `A poll needs 1 to ${DISCORD_LIMITS.MAX_POLL_ANSWERS} answers.`,
    );
  }
  if (poll.duration_hours === 0 || poll.duration_hours > DISCORD_LIMITS.MAX_POLL_HOURS) {
    v.push(
      "error",
      "discord_limit",
      pollBlockId,
      triggerLabel,
      `Poll duration must be 1 to ${DISCORD_LIMITS.MAX_POLL_HOURS} hours.`,
    );
  }
  for (let i = 0; i < poll.answers.length; i += 1) {
    const answer = poll.answers[i];
    const ansBlockId = node.pollAnswerBlockIds?.[i] ?? pollBlockId;
    v.checkRequiredText(
      answer.text,
      DISCORD_LIMITS.MAX_POLL_ANSWER_LEN,
      "Poll answer",
      ansBlockId,
      triggerLabel,
    );
    if (answer.emoji && !isEmojiOrTemplate(answer.emoji)) {
      v.push(
        "error",
        "structure",
        ansBlockId,
        triggerLabel,
        `"${answer.emoji}" is not a valid Discord emoji.`,
      );
    }
  }
}

function validateAttachments(
  v: Validator,
  attachments: Statement["type"] extends never
    ? never
    : { filename: string; content: string }[] | undefined,
  node: StatementNode,
  triggerLabel: string,
): void {
  if (!attachments || attachments.length === 0) {
    return;
  }
  if (attachments.length > DISCORD_LIMITS.MAX_ATTACHMENTS) {
    v.push(
      "error",
      "discord_limit",
      node.attachmentBlockIds?.[DISCORD_LIMITS.MAX_ATTACHMENTS] ?? node.blockId,
      triggerLabel,
      `A message can have at most ${DISCORD_LIMITS.MAX_ATTACHMENTS} attachments.`,
    );
  }
  for (let i = 0; i < attachments.length; i += 1) {
    const att = attachments[i];
    const attBlockId = node.attachmentBlockIds?.[i] ?? node.blockId;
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
        `"${att.filename}" is not a valid attachment filename.`,
      );
    }
    v.checkRequiredText(
      att.content,
      DISCORD_LIMITS.MAX_ATTACHMENT_CONTENT_LEN,
      "Attachment content",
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
      `A modal needs 1 to ${DISCORD_LIMITS.MAX_MODAL_INPUTS} text inputs.`,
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
        componentIdProblem(input.id, "Modal input ID"),
      );
    } else if (seen.has(input.id)) {
      v.push(
        "error",
        "structure",
        inputBlockId,
        triggerLabel,
        `Modal input ID "${input.id}" is duplicated in this modal.`,
      );
    } else {
      seen.add(input.id);
    }
    v.checkRequiredText(
      input.label,
      DISCORD_LIMITS.MAX_MODAL_LABEL_LEN,
      "Modal input label",
      inputBlockId,
      triggerLabel,
    );
    v.checkOptionalText(
      input.placeholder,
      DISCORD_LIMITS.MAX_MODAL_PLACEHOLDER_LEN,
      "Modal input placeholder",
      inputBlockId,
      triggerLabel,
    );
    v.checkOptionalText(
      input.value,
      DISCORD_LIMITS.MAX_MODAL_VALUE_LEN,
      "Modal input value",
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
        `The length of a form field goes from 0 to ${DISCORD_LIMITS.MAX_MODAL_VALUE_LEN} characters, the smallest first.`,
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
        `Values can be nested at most ${DISCORD_LIMITS.MAX_EXPR_DEPTH} times.`,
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
          `Text exceeds ${DISCORD_LIMITS.MAX_MESSAGE_LEN} characters.`,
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
          `Saved ${expr.scope} variables cannot be used with "${triggerLabel}".`,
        );
      }
      if (checkIntrinsic && !isValidVariableName(expr.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          `Variable "${expr.name}" must be 1–32 lowercase letters, digits, or "_".`,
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
          "Listing variable keys needs a persistent variable scope.",
        );
      }
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          `Saved ${expr.scope} variables cannot be used with "${triggerLabel}".`,
        );
      }
      if (checkIntrinsic && !/^[a-z0-9_]{0,32}$/.test(expr.prefix)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          `Variable key prefix "${expr.prefix}" must use up to 32 lowercase letters, digits, or "_".`,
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
          "Reading a computed stored value needs a persistent variable scope.",
        );
      }
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          `Saved ${expr.scope} variables cannot be used with "${triggerLabel}".`,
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
          "Scores need a persistent variable scope.",
        );
      }
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          `Saved ${expr.scope} variables cannot be used with "${triggerLabel}".`,
        );
      }
      if (checkIntrinsic && !isValidVariableName(expr.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          "Scoreboard name must be a valid variable name.",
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
          "Scoreboards need a persistent variable scope.",
        );
      }
      if (!supportsVariableScope(trigger, expr.scope)) {
        v.push(
          "error",
          "compatibility",
          blockId,
          triggerLabel,
          `Saved ${expr.scope} variables cannot be used with "${triggerLabel}".`,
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
          "A scoreboard needs a valid name and a limit from 1 to 100.",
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
            "Command option values can only be read inside slash commands.",
          );
        } else if (v.options && !v.options.some((opt) => opt.name === expr.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `This command has no option named "${expr.name}".`,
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
          "Selected menu value can only be used inside a select menu trigger.",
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
          "Modal input values can only be read inside a modal submit trigger.",
        );
      } else if (checkIntrinsic && !isValidComponentId(expr.id)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          componentIdProblem(expr.id, "Modal field ID"),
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
          "Right-clicked target values can only be used in user/message menu triggers.",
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
          "Use RSS item fields inside a new RSS item trigger.",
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
          "Custom event payload values can only be read inside a custom event trigger.",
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
          "Webhook payload values can only be read inside an incoming webhook trigger.",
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
          "Webhook header values can only be read inside an incoming webhook trigger.",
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
          `Role check cannot be used with "${triggerLabel}".`,
        );
      } else if (checkIntrinsic && !isValidSnowflakeId(expr.role_id)) {
        v.push(
          "error",
          "id",
          blockId,
          triggerLabel,
          `"${expr.role_id}" is not a valid Discord role ID (17–20 digits).`,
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
          `Role check cannot be used with "${triggerLabel}".`,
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
          `Permission check cannot be used with "${triggerLabel}" (only commands, buttons, menus, and modals include permissions).`,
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
          `Random choices list exceeds ${DISCORD_LIMITS.MAX_MESSAGE_LEN} characters.`,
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
            `Random choice needs 1 to ${DISCORD_LIMITS.MAX_RANDOM_CHOICE_ITEMS} comma-separated items.`,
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
          "Saved member/server variables cannot be used with a schedule trigger.",
        );
      }
      if (checkIntrinsic && !isValidVariableName(expr.name)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          triggerLabel,
          `Variable "${expr.name}" must be 1–32 lowercase letters, digits, or "_".`,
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
          "List separator must be 1 to 16 characters.",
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
      `Warnings exist only on a server: they cannot be used with "${triggerLabel}".`,
    );
  }
  if (checkIntrinsic) {
    v.checkIdOrTemplate(memberId, "Member ID", blockId, triggerLabel);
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
      `${action} only works after a command, a button, a menu or a form.`,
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
        `A trigger can have at most ${DISCORD_LIMITS.MAX_STEPS} steps.`,
      );
    }

    if (trigger?.type === "autocomplete" && !isAllowedInSuggestions(stmt)) {
      v.push(
        "error",
        "compatibility",
        blockId,
        triggerLabel,
        "Suggestions are computed at each keystroke: use only logic, values and local variables here. Saved variables can be read, not changed.",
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
            `Custom event name "${stmt.name}" must be 1–32 lowercase letters, digits, "-" or "_".`,
          );
        } else if (checkIntrinsic && !state.customEventNames.has(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `No custom event named "${stmt.name}" is defined.`,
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
            `Reply cannot be used with "${triggerLabel}".`,
          );
        }
        state.canShowModal = false;
        if (!checkIntrinsic) {
          break;
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          "Message content",
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateComponents(v, stmt, node, triggerLabel);
        validatePoll(v, stmt.poll, node, triggerLabel);
        validateAttachments(v, stmt.attachments, node, triggerLabel);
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
            "Reply needs text, an embed, a poll, or an attachment.",
          );
        }
        break;
      }
      case "send_message": {
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        if (stmt.reply_to_message_id?.trim()) {
          v.checkIdOrTemplate(
            stmt.reply_to_message_id,
            "Reply-to message ID",
            blockId,
            triggerLabel,
          );
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          "Message content",
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateComponents(v, stmt, node, triggerLabel);
        validatePoll(v, stmt.poll, node, triggerLabel);
        validateAttachments(v, stmt.attachments, node, triggerLabel);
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
            "Message needs text, an embed, a poll, or an attachment.",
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
            `Interaction follow-up cannot be used with "${triggerLabel}".`,
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          "Follow-up content",
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateComponents(v, stmt, node, triggerLabel);
        validatePoll(v, stmt.poll, node, triggerLabel);
        validateAttachments(v, stmt.attachments, node, triggerLabel);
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
            "Interaction follow-up needs text, an embed, a poll, or an attachment.",
          );
        }
        state.canShowModal = false;
        break;
      }
      case "transfer_message": {
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.source_channel_id, "Source channel ID", blockId, triggerLabel);
        v.checkIdOrTemplate(stmt.message_id, "Message ID", blockId, triggerLabel);
        v.checkIdOrTemplate(
          stmt.destination_channel_id,
          "Destination channel ID",
          blockId,
          triggerLabel,
        );
        break;
      }
      case "send_temporary_message": {
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          "Temporary message content",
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
            `Temporary message deletion must be between 1 and ${DISCORD_LIMITS.MAX_TEMPORARY_MESSAGE_SECONDS.toLocaleString("en-US")} seconds.`,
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
              "Update clicked message only works in button or select menu triggers.",
            );
          }
          state.canShowModal = false;
        }
        if (!checkIntrinsic) {
          break;
        }
        if (stmt.type === "edit_message") {
          v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
          v.checkIdOrTemplate(stmt.message_id, "Message ID", blockId, triggerLabel);
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          "Message content",
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        validateComponents(v, stmt, node, triggerLabel);
        if (!stmt.content.trim() && !stmt.embeds?.length && !stmt.components?.length) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            "Message update needs text, an embed, or a component.",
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
            `Original interaction responses can only be managed from an interaction, not "${triggerLabel}".`,
          );
        }
        state.canShowModal = false;
        if (checkIntrinsic && stmt.type === "edit_original_interaction_response") {
          v.checkOptionalText(
            stmt.content,
            DISCORD_LIMITS.MAX_MESSAGE_LEN,
            "Original interaction response content",
            blockId,
            triggerLabel,
          );
          validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
          validateComponents(v, stmt, node, triggerLabel);
          if (!stmt.content.trim() && !stmt.embeds?.length && !stmt.components?.length) {
            v.push(
              "error",
              "missing_value",
              blockId,
              triggerLabel,
              "Original interaction response needs text, an embed, or a component.",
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
            "Defer interaction can only be used with an interaction trigger.",
          );
        } else if (!state.canShowModal) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Defer interaction must happen before replying, updating, opening a modal, or waiting.",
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
            `Opening a modal cannot be used with "${triggerLabel}".`,
          );
        } else if (!state.canShowModal) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Opening a modal must happen before replying, updating, or waiting.",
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
            componentIdProblem(stmt.id, "Modal ID"),
          );
        }
        v.checkRequiredText(
          stmt.title,
          DISCORD_LIMITS.MAX_MODAL_TITLE_LEN,
          "Modal title",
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
            `Create thread from message cannot be used with "${triggerLabel}".`,
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_THREAD_NAME_LEN,
          "Thread name",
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
            "Auto-archive duration must be 1h, 24h, 3 days, or 1 week.",
          );
        }
        break;
      case "create_thread":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_THREAD_NAME_LEN,
          "Thread name",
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
            "Auto-archive duration must be 1h, 24h, 3 days, or 1 week.",
          );
        }
        break;
      case "create_forum_post":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Forum channel ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.title,
          DISCORD_LIMITS.MAX_THREAD_NAME_LEN,
          "Forum post title",
          blockId,
          triggerLabel,
        );
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          "Forum post content",
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        if (!stmt.content.trim() && !stmt.embeds?.length) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            "Forum post needs starter text or an embed.",
          );
        }
        break;
      case "join_thread":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.thread_id, "Thread ID", blockId, triggerLabel);
        }
        break;
      case "create_temporary_voice":
        if (trigger && trigger.type !== "voice_join") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            'Create temporary voice channel only works under "when a member joins voice channel".',
          );
        } else if (trigger && !trigger.channel_id) {
          v.push(
            "warning",
            "compatibility",
            blockId,
            triggerLabel,
            "Choose a channel in the trigger: without one, every member who connects to voice is moved out of the channel they joined.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_CHANNEL_NAME_LEN,
          "Channel name",
          blockId,
          triggerLabel,
        );
        if (stmt.category_id) {
          v.checkIdOrTemplate(stmt.category_id, "Category ID", blockId, triggerLabel);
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
            `Voice channel limit must be between 0 and ${DISCORD_LIMITS.MAX_VOICE_USER_LIMIT} members.`,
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
            "Create channel requires a server trigger and cannot run on a schedule.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_CHANNEL_NAME_LEN,
          "Channel name",
          blockId,
          triggerLabel,
        );
        if (stmt.category_id) {
          v.checkIdOrTemplate(stmt.category_id, "Category ID", blockId, triggerLabel);
        }
        if (stmt.topic) {
          v.checkOptionalText(
            stmt.topic,
            DISCORD_LIMITS.MAX_CHANNEL_TOPIC_LEN,
            "Channel topic",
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
            `Slowmode delay must be between 0 and ${DISCORD_LIMITS.MAX_SLOWMODE_SECONDS} seconds.`,
          );
        }
        break;
      case "delete_channel":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
            blockId,
            triggerLabel,
          );
        }
        break;
      case "set_channel_permission":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
          v.checkIdOrTemplate(stmt.target_id, "Target ID", blockId, triggerLabel);
        }
        break;
      case "update_thread":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.thread_id, "Thread ID", blockId, triggerLabel);
        if (stmt.name) {
          v.checkOptionalText(
            stmt.name,
            DISCORD_LIMITS.MAX_THREAD_NAME_LEN,
            "Thread name",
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
            "Update thread needs at least a new name, archive change, or lock change.",
          );
        }
        break;
      case "add_thread_member":
      case "remove_thread_member":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.thread_id, "Thread ID", blockId, triggerLabel);
          v.checkIdOrTemplate(stmt.member_id, "Member ID", blockId, triggerLabel);
        }
        break;
      case "pin_message":
      case "unpin_message":
      case "publish_message":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
          v.checkIdOrTemplate(stmt.message_id, "Message ID", blockId, triggerLabel);
        }
        break;
      case "bulk_delete_messages":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        if (stmt.count < 2 || stmt.count > 100) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            "Bulk delete count must be between 2 and 100.",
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
            `React cannot be used with "${triggerLabel}".`,
          );
        }
        if (checkIntrinsic && !isEmojiOrTemplate(stmt.emoji)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            `"${stmt.emoji}" is not a valid unicode emoji or custom name:id emoji.`,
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
            `Role action cannot be used with "${triggerLabel}".`,
          );
        }
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.role_id, "Role ID", blockId, triggerLabel);
        }
        break;
      case "timeout":
        if (trigger && NO_GUILD_TRIGGERS.has(trigger.type)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            "Timeout cannot be used with a schedule trigger.",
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
            "Timeout must last between 1 second and 28 days.",
          );
        }
        v.checkIdOrTemplate(stmt.member_id, "Member ID", blockId, triggerLabel);
        v.checkOptionalText(
          stmt.reason,
          DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
          "Moderation reason",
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
            `${stmt.type} cannot be used with a schedule trigger.`,
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.member_id, "Member ID", blockId, triggerLabel);
        v.checkOptionalText(
          stmt.reason,
          DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
          "Moderation reason",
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
            "Warning reason",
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
            "unban cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.user_id, "User ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "remove timeout cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.member_id, "Member ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "set nickname cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.member_id, "Member ID", blockId, triggerLabel);
        if (stmt.nickname) {
          v.checkOptionalText(
            stmt.nickname,
            DISCORD_LIMITS.MAX_NICKNAME_LEN,
            "Nickname",
            blockId,
            triggerLabel,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "moderate voice cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.member_id, "Member ID", blockId, triggerLabel);
        if (stmt.action === "move") {
          if (!stmt.channel_id?.trim()) {
            v.push(
              "error",
              "missing_value",
              blockId,
              triggerLabel,
              "Voice move action requires a destination voice channel ID.",
            );
          } else {
            v.checkIdOrTemplate(stmt.channel_id, "Destination channel ID", blockId, triggerLabel);
          }
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "set member role cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.member_id, "Member ID", blockId, triggerLabel);
        v.checkIdOrTemplate(stmt.role_id, "Role ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "create role cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_ROLE_NAME_LEN,
          "Role name",
          blockId,
          triggerLabel,
        );
        if (stmt.color && !isValidHexColor(stmt.color)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            `"${stmt.color}" is not a valid hex color like #5865F2.`,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "update role cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.role_id, "Role ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_ROLE_NAME_LEN,
          "Role name",
          blockId,
          triggerLabel,
        );
        if (stmt.color && !isValidHexColor(stmt.color)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            `"${stmt.color}" is not a valid hex color like #5865F2.`,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "move role cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.role_id, "Role ID", blockId, triggerLabel);
        if (!Number.isInteger(stmt.position) || stmt.position < 1 || stmt.position > 249) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Role position must be a whole number from 1 to 249.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "rename server cannot be used with a schedule trigger.",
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
            "Server update needs a name or icon.",
          );
        }
        if (stmt.name) {
          v.checkRequiredText(
            stmt.name,
            DISCORD_LIMITS.MAX_GUILD_NAME_LEN,
            "Server name",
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
            "Server icon must be a PNG, JPEG, WebP, or GIF data URI encoded in base64.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "update server widget cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        if (stmt.channel_id) {
          v.checkIdOrTemplate(stmt.channel_id, "Widget channel ID", blockId, triggerLabel);
        }
        if (stmt.clear_channel && stmt.channel_id) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Widget update cannot set and clear the invitation channel together.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "update server rules channel cannot be used with a schedule trigger.",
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
            "Rules channel update needs a channel or an explicit clear request.",
          );
        }
        if (stmt.channel_id) {
          v.checkIdOrTemplate(stmt.channel_id, "Rules channel ID", blockId, triggerLabel);
        }
        if (stmt.clear_channel && stmt.channel_id) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Rules channel update cannot set and clear a channel together.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "update server public updates channel cannot be used with a schedule trigger.",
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
            "Public updates channel update needs a channel or an explicit clear request.",
          );
        }
        if (stmt.channel_id) {
          v.checkIdOrTemplate(stmt.channel_id, "Public updates channel ID", blockId, triggerLabel);
        }
        if (stmt.clear_channel && stmt.channel_id) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Public updates channel update cannot set and clear a channel together.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "update server system channel cannot be used with a schedule trigger.",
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
            "System channel update needs a channel or an explicit clear request.",
          );
        }
        if (stmt.channel_id) {
          v.checkIdOrTemplate(stmt.channel_id, "System channel ID", blockId, triggerLabel);
        }
        if (stmt.clear_channel && stmt.channel_id) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "System channel update cannot set and clear a channel together.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "delete role cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.role_id, "Role ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "create server sticker cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_STICKER_NAME_LEN,
          "Sticker name",
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(stmt.description, 100, "Sticker description", blockId, triggerLabel);
        v.checkRequiredText(stmt.tags, 200, "Sticker tags", blockId, triggerLabel);
        if (!isValidBase64(stmt.file_base64, DISCORD_LIMITS.MAX_STICKER_FILE_BYTES)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Sticker file must be non-empty Base64 data up to 512 KiB.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "update server sticker cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.sticker_id, "Server sticker ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_STICKER_NAME_LEN,
          "Sticker name",
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(stmt.description, 100, "Sticker description", blockId, triggerLabel);
        v.checkRequiredText(stmt.tags, 200, "Sticker tags", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "create server emoji cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_EMOJI_NAME_LEN,
          "Emoji name",
          blockId,
          triggerLabel,
        );
        if (!isValidImageDataUri(stmt.image)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Emoji image must be a PNG, JPEG, WebP, or GIF data URI encoded in base64.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "delete server emoji cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.emoji_id, "Server emoji ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "update server emoji cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.emoji_id, "Server emoji ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_EMOJI_NAME_LEN,
          "Emoji name",
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "delete server sticker cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.sticker_id, "Server sticker ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "create AutoMod rule cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_AUTOMOD_RULE_NAME_LEN,
          "AutoMod rule name",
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
            `AutoMod rule needs 1–${DISCORD_LIMITS.MAX_AUTOMOD_KEYWORDS} comma-separated keywords (max ${DISCORD_LIMITS.MAX_AUTOMOD_KEYWORD_LEN} characters each).`,
          );
        }
        if (stmt.custom_message) {
          v.checkOptionalText(
            stmt.custom_message,
            DISCORD_LIMITS.MAX_AUTOMOD_CUSTOM_MESSAGE_LEN,
            "AutoMod explanation",
            blockId,
            triggerLabel,
          );
        }
        if (stmt.alert_channel_id) {
          v.checkIdOrTemplate(stmt.alert_channel_id, "Alert channel ID", blockId, triggerLabel);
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
            `${stmt.type === "update_automod_rule" ? "update" : "delete"} AutoMod rule cannot be used with a schedule trigger.`,
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.rule_id, "AutoMod rule ID", blockId, triggerLabel);
        if (stmt.type === "update_automod_rule") {
          v.checkRequiredText(
            stmt.name,
            DISCORD_LIMITS.MAX_AUTOMOD_RULE_NAME_LEN,
            "AutoMod rule name",
            blockId,
            triggerLabel,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "Delete triggering message only works on message triggers.",
          );
        }
        break;
      case "delete_message_by_id":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        v.checkIdOrTemplate(stmt.message_id, "Message ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
            blockId,
            triggerLabel,
          );
        }
        break;
      case "clear_reactions":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        v.checkIdOrTemplate(stmt.message_id, "Message ID", blockId, triggerLabel);
        if (stmt.emoji && !isEmojiOrTemplate(stmt.emoji)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            `"${stmt.emoji}" is not a valid unicode emoji or custom name:id emoji.`,
          );
        }
        break;
      case "remove_user_reaction":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        v.checkIdOrTemplate(stmt.message_id, "Message ID", blockId, triggerLabel);
        v.checkIdOrTemplate(stmt.user_id, "User ID", blockId, triggerLabel);
        if (!isEmojiOrTemplate(stmt.emoji)) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            `"${stmt.emoji}" is not a valid unicode emoji or custom name:id emoji.`,
          );
        }
        break;
      case "end_poll":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
          v.checkIdOrTemplate(stmt.message_id, "Message ID", blockId, triggerLabel);
        }
        break;
      case "create_invite":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        if (
          stmt.max_age_seconds < 0 ||
          stmt.max_age_seconds > DISCORD_LIMITS.MAX_INVITE_AGE_SECONDS
        ) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Invite max age must be between 0 and ${DISCORD_LIMITS.MAX_INVITE_AGE_SECONDS} seconds.`,
          );
        }
        if (stmt.max_uses < 0 || stmt.max_uses > DISCORD_LIMITS.MAX_INVITE_USES) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Invite max uses must be between 0 and ${DISCORD_LIMITS.MAX_INVITE_USES}.`,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
              "Invite code cannot be blank or contain spaces.",
            );
          }
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "create scheduled event cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_EVENT_NAME_LEN,
          "Scheduled event name",
          blockId,
          triggerLabel,
        );
        v.checkRequiredText(
          stmt.location,
          DISCORD_LIMITS.MAX_EVENT_LOCATION_LEN,
          "Event location",
          blockId,
          triggerLabel,
        );
        if (stmt.description) {
          v.checkOptionalText(
            stmt.description,
            DISCORD_LIMITS.MAX_EVENT_DESCRIPTION_LEN,
            "Event description",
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
            `Event start/duration must be between 1 and ${DISCORD_LIMITS.MAX_EVENT_OFFSET_MINUTES} minutes.`,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "update scheduled event cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.event_id, "Event ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_EVENT_NAME_LEN,
          "Scheduled event name",
          blockId,
          triggerLabel,
        );
        if (stmt.description) {
          v.checkOptionalText(
            stmt.description,
            DISCORD_LIMITS.MAX_EVENT_DESCRIPTION_LEN,
            "Event description",
            blockId,
            triggerLabel,
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "delete scheduled event cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.event_id, "Event ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
            blockId,
            triggerLabel,
          );
        }
        break;
      case "create_webhook":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_WEBHOOK_NAME_LEN,
          "Webhook name",
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
            blockId,
            triggerLabel,
          );
        }
        break;
      case "execute_webhook":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.webhook_id, "Webhook ID", blockId, triggerLabel);
        if (stmt.thread_id) {
          v.checkIdOrTemplate(stmt.thread_id, "Thread ID", blockId, triggerLabel);
        }
        if (stmt.username) {
          v.checkOptionalText(
            stmt.username,
            DISCORD_LIMITS.MAX_WEBHOOK_NAME_LEN,
            "Webhook username",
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
            "Webhook avatar URL must start with http:// or https://.",
          );
        }
        v.checkOptionalText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          "Webhook content",
          blockId,
          triggerLabel,
        );
        validateEmbeds(v, stmt.embeds, node.embeds, blockId, triggerLabel);
        if (!stmt.content.trim() && !stmt.embeds.length) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            "Webhook message needs text or at least one embed.",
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
            "update webhook cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.webhook_id, "Webhook ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.name,
          DISCORD_LIMITS.MAX_WEBHOOK_NAME_LEN,
          "Webhook name",
          blockId,
          triggerLabel,
        );
        if (stmt.channel_id) {
          v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "delete webhook cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.webhook_id, "Webhook ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            `${stmt.type.replace(/_/g, " ")} cannot be used with a schedule trigger.`,
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.topic,
          DISCORD_LIMITS.MAX_STAGE_TOPIC_LEN,
          "Stage topic",
          blockId,
          triggerLabel,
        );
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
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
            "delete stage instance cannot be used with a schedule trigger.",
          );
        }
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
            blockId,
            triggerLabel,
          );
        }
        break;
      case "update_channel":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        if (stmt.name) {
          v.checkOptionalText(
            stmt.name,
            DISCORD_LIMITS.MAX_CHANNEL_NAME_LEN,
            "Channel name",
            blockId,
            triggerLabel,
          );
        }
        if (stmt.topic) {
          v.checkOptionalText(
            stmt.topic,
            DISCORD_LIMITS.MAX_CHANNEL_TOPIC_LEN,
            "Channel topic",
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
            `Slowmode delay must be between 0 and ${DISCORD_LIMITS.MAX_SLOWMODE_SECONDS} seconds.`,
          );
        }
        if (!stmt.name?.trim() && !stmt.topic?.trim() && stmt.slowmode_seconds === undefined) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            "Channel update needs at least one of name, topic, or slowmode.",
          );
        }
        if (stmt.reason) {
          v.checkOptionalText(
            stmt.reason,
            DISCORD_LIMITS.MAX_AUDIT_REASON_LEN,
            "Audit reason",
            blockId,
            triggerLabel,
          );
        }
        break;
      case "trigger_typing":
        if (checkIntrinsic) {
          v.checkIdOrTemplate(stmt.channel_id, "Channel ID", blockId, triggerLabel);
        }
        break;
      case "direct_message":
        if (!checkIntrinsic) {
          break;
        }
        v.checkIdOrTemplate(stmt.member_id, "Member ID", blockId, triggerLabel);
        v.checkRequiredText(
          stmt.content,
          DISCORD_LIMITS.MAX_MESSAGE_LEN,
          "Direct message",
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
            `If blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
            `Saved ${stmt.scope} variables cannot be used with "${triggerLabel}".`,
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
            `Variable "${stmt.name}" must be 1–32 lowercase letters, digits, or "_".`,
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
              "Writing a computed stored value needs a persistent variable scope.",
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
              "A variable TTL needs a persistent variable scope.",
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
              `Variable TTL must be between 1 and ${DISCORD_LIMITS.MAX_VARIABLE_TTL_SECONDS} seconds.`,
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
            "Compare-and-set needs a persistent variable scope.",
          );
        }
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            `Saved ${stmt.scope} variables cannot be used with "${triggerLabel}".`,
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `Variable "${stmt.name}" must be 1–32 lowercase letters, digits, or "_".`,
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.result_var)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `Local result "${stmt.result_var}" must be 1–32 lowercase letters, digits, or "_".`,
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
            "Transactions may contain only storage mutations, never Discord actions or waits.",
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
      case "acquire_mutex":
        if (stmt.scope === "local") {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            "Mutexes need a persistent variable scope.",
          );
        }
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            `Saved ${stmt.scope} variables cannot be used with "${triggerLabel}".`,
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
            "A mutex needs a 1–24 character name and a valid local token name.",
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
            "Mutexes need a persistent variable scope.",
          );
        }
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            `Saved ${stmt.scope} variables cannot be used with "${triggerLabel}".`,
          );
        }
        if (checkIntrinsic && !/^[a-z0-9_]{1,24}$/.test(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            "A mutex name must use 1–24 lowercase letters, digits, or _.",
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
            "Scores need a persistent variable scope.",
          );
        }
        if (!supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            `Saved ${stmt.scope} variables cannot be used with "${triggerLabel}".`,
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            "Scoreboard name must be a valid variable name.",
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
            `Waits must last 1 to ${DISCORD_LIMITS.MAX_WAIT_SECONDS} seconds.`,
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
              `No subflow named "${stmt.name}" is defined.`,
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
              `Subflow "${stmt.name}" cannot call itself recursively.`,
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
              `Subflows can be nested at most ${DISCORD_LIMITS.MAX_SUBFLOW_DEPTH} levels deep.`,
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
        requireInteraction(v, trigger, blockId, triggerLabel, "Asking for a confirmation");
        if (checkIntrinsic) {
          v.checkRequiredText(
            stmt.content,
            DISCORD_LIMITS.MAX_MESSAGE_LEN,
            "Question",
            blockId,
            triggerLabel,
          );
          for (const label of [stmt.yes_label, stmt.no_label]) {
            v.checkRequiredText(
              label,
              DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN,
              "Button label",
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
              "The run ends when it asks for a confirmation: put what follows under one of its buttons.",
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
            `Blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
        requireInteraction(v, trigger, blockId, triggerLabel, "Showing a list in pages");
        state.canShowModal = false;
        if (checkIntrinsic) {
          v.checkRequiredText(
            stmt.title,
            DISCORD_LIMITS.MAX_EMBED_TITLE_LEN,
            "List title",
            blockId,
            triggerLabel,
          );
          if (stmt.per_page < 1 || stmt.per_page > MAX_PAGE_ITEMS) {
            v.push(
              "error",
              "structure",
              blockId,
              triggerLabel,
              `A page can hold between 1 and ${MAX_PAGE_ITEMS} items.`,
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
            "“Suggest the choices” only works under “when someone types in an option”.",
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
            `Variable "${stmt.index_var}" must be 1–32 lowercase letters, digits, or "_".`,
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
            `A while loop can run between 1 and ${DISCORD_LIMITS.MAX_REPEAT_COUNT} turns.`,
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
            "List separator must be 1 to 16 characters.",
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.item_var)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `Variable "${stmt.item_var}" must be 1–32 lowercase letters, digits, or "_".`,
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
            `Value local "${stmt.item_var}" must be 1–32 lowercase letters, digits, or "_".`,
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
            `Index local "${stmt.index_var}" must be 1–32 lowercase letters, digits, or "_".`,
          );
        }
        if (checkIntrinsic && stmt.index_var && stmt.index_var === stmt.item_var) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            "Native for-each item and index locals must use different names.",
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
            `${stmt.type === "break" ? "Break loop" : "Next iteration"} can only be used inside a repeat or for-each loop.`,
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
            `Saved ${stmt.scope} cooldowns cannot be used with "${triggerLabel}".`,
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.key)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `Cooldown key "${stmt.key}" must be 1–32 lowercase letters, digits, or "_".`,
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
            `Cooldown duration must be between 1 and ${DISCORD_LIMITS.MAX_COOLDOWN_SECONDS} seconds.`,
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
            `Parallel needs 2 to ${DISCORD_LIMITS.MAX_PARALLEL_ACTIONS} independent HTTP, metric, owner-notification, or log actions.`,
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
        const label = stmt.type === "retry" ? "Retry" : "Action timeout";
        const countValid = stmt.actions.length === 1;
        const actionValid = countValid && isRetryTimeoutSafeStatement(stmt.actions[0]!);
        if (checkIntrinsic && !actionValid) {
          v.push(
            "error",
            "structure",
            blockId,
            triggerLabel,
            `${label} needs exactly one safe action: an HTTP GET request, Discord read, or typing indicator.`,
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
            `Retry attempts must be between 1 and ${DISCORD_LIMITS.MAX_FLOW_RETRY_ATTEMPTS}.`,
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
            `Retry backoff must be between 1 and ${DISCORD_LIMITS.MAX_FLOW_RETRY_BACKOFF_SECONDS} seconds.`,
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
            `Action timeout must be between 1 and ${DISCORD_LIMITS.MAX_FLOW_TIMEOUT_SECONDS} seconds.`,
          );
        }
        if (nesting + 1 > DISCORD_LIMITS.MAX_NESTING) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            `Blocks can be nested at most ${DISCORD_LIMITS.MAX_NESTING} times.`,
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
            "Debounce needs a persistent scope so it survives between events.",
          );
        }
        if (stmt.scope !== "local" && !supportsVariableScope(trigger, stmt.scope)) {
          v.push(
            "error",
            "compatibility",
            blockId,
            triggerLabel,
            `Saved ${stmt.scope} debounces cannot be used with "${triggerLabel}".`,
          );
        }
        if (checkIntrinsic && !isValidVariableName(stmt.key)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `Debounce key "${stmt.key}" must be 1–32 lowercase letters, digits, or "_".`,
          );
        }
        if (checkIntrinsic && !isValidDiscordName(stmt.event_name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `Custom event name "${stmt.event_name}" must be 1–32 lowercase letters, digits, "-" or "_".`,
          );
        } else if (checkIntrinsic && !state.customEventNames.has(stmt.event_name)) {
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `No custom event named "${stmt.event_name}" is defined.`,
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
            `Debounce duration must be between 1 and ${DISCORD_LIMITS.MAX_COOLDOWN_SECONDS} seconds.`,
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
            "Declare a new RSS item trigger for this URL first.",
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
              err ?? "Feed URLs cannot contain secrets or fragments.",
            );
        }
        if (stmt.type === "rss_read" && !state.customEventNames.has(stmt.event_name))
          v.push(
            "error",
            "missing_value",
            blockId,
            triggerLabel,
            `No custom event named "${stmt.event_name}" is defined.`,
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
            `HTTP request body must be at most ${DISCORD_LIMITS.MAX_HTTP_BODY_LEN} characters.`,
          );
        }
        if (stmt.body?.trim() && stmt.json_body) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            "An HTTP request can use either a text body or a JSON body, not both.",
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
            "HTTP timeout must be an integer between 1 and 30 seconds.",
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
              "HTTP retry attempts must be an integer between 1 and 5.",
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
              "HTTP retry backoff must be an integer between 1 and 60 seconds.",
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
              "HTTP pagination needs a valid query parameter name.",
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
              "HTTP pagination must fetch between 1 and 10 pages.",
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
            "A Discord read limit must be an integer between 1 and 100.",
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
            "An attachment index must be an integer between 0 and 99.",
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
            `Webhook response cannot be used with "${triggerLabel}".`,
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
            `HTTP response status "${stmt.status}" must be between 200 and 599.`,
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
            `HTTP response body must be at most ${DISCORD_LIMITS.MAX_HTTP_BODY_LEN} characters.`,
          );
        }
        if (stmt.body?.trim() && stmt.json_body) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            triggerLabel,
            "A webhook response can use either a text body or a JSON body, not both.",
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
    return "HTTP request URL cannot be empty.";
  }
  if (trimmed.length > DISCORD_LIMITS.MAX_URL_LEN) {
    return `HTTP request URL must be at most ${DISCORD_LIMITS.MAX_URL_LEN} characters.`;
  }
  if (/[\s\p{Cc}]/u.test(trimmed)) {
    return "HTTP request URL cannot contain whitespace or control characters.";
  }
  if (trimmed.startsWith("http://")) {
    return "HTTP request URL must use https:// (http:// is not allowed).";
  }
  if (trimmed.startsWith("https://")) {
    const rest = trimmed.slice("https://".length);
    const authority = rest.split(/[/?#]/, 1)[0] ?? "";
    if (!authority) {
      return "HTTP request URL must include a hostname.";
    }
    if (authority.includes("@")) {
      return "HTTP request URL cannot contain username or password credentials.";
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
      return "HTTP request URL cannot target localhost or internal addresses.";
    }
    return null;
  }
  if (trimmed.startsWith("{")) {
    return null;
  }
  return "HTTP request URL must start with https:// or a template placeholder.";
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
      return `Header "${name}" cannot be set on a webhook response.`;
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
    return `HTTP requests can include at most ${DISCORD_LIMITS.MAX_HTTP_HEADERS} headers.`;
  }
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon <= 0) {
      return `Invalid HTTP header "${line}": expected "Name: Value".`;
    }
    const name = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
      return `Invalid HTTP header name "${name}".`;
    }
    const lower = name.toLowerCase();
    if (RESTRICTED_HTTP_HEADERS.has(lower) || lower.startsWith("proxy-")) {
      return `HTTP header "${name}" is managed automatically and cannot be overridden.`;
    }
    if (/[\r\n\0]/.test(value)) {
      return `HTTP header "${name}" contains invalid control characters.`;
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
    v.push("error", "missing_value", blockId, label, `No slash command named "${command}".`);
    return;
  }
  const option = v.options.find((candidate) => candidate.name === trigger.option);
  if (!option) {
    v.push(
      "error",
      "missing_value",
      blockId,
      label,
      `"${command}" has no option named "${trigger.option}".`,
    );
    return;
  }
  if (option.kind !== "string" && option.kind !== "integer" && option.kind !== "number") {
    v.push(
      "error",
      "compatibility",
      blockId,
      label,
      `Option "${option.name}" supports suggestions only for text, integer, or decimal kinds.`,
    );
  }
  if (option.choices?.length || option.autocomplete?.length) {
    v.push(
      "error",
      "structure",
      blockId,
      label,
      `Option "${option.name}" already has a list of choices or suggestions: remove it, or this trigger.`,
    );
  }
  const path = `${command} ${option.name}`;
  if (known.has(path)) {
    v.push(
      "error",
      "structure",
      blockId,
      label,
      `Option "${option.name}" of "${command}" already has a trigger for its suggestions.`,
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
        `A bot can have at most ${DISCORD_LIMITS.MAX_SCHEDULES} scheduled triggers.`,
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
        "A command needs at least one Discord context.",
      );
    }
    if (integrationTypes.length === 0) {
      v.push(
        "error",
        "compatibility",
        blockId,
        label,
        "A command needs at least one Discord installation type.",
      );
    }
    if (contexts.includes("private_channel") && !integrationTypes.includes("user_install")) {
      v.push(
        "error",
        "compatibility",
        blockId,
        label,
        "PRIVATE_CHANNEL requires a user-installable Discord application.",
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
        "Server-only actions require a guild-only command until the flow proves the bot is in the server.",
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
          `Command name "${trigger.name}" must be 1–32 lowercase letters, digits, "-" or "_".`,
        );
      } else {
        if (state.subcommandNamesByCmd.has(trigger.name)) {
          v.push(
            "error",
            "structure",
            blockId,
            label,
            `Command "/${trigger.name}" cannot mix top-level actions and subcommands.`,
          );
        }
        if (state.slashCommands.has(trigger.name)) {
          v.push(
            "error",
            "structure",
            blockId,
            label,
            `Command "/${trigger.name}" is defined more than once.`,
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
          "Command description must be 1–100 characters.",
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
          `Command name "${trigger.command}" must be 1–32 lowercase letters, digits, "-" or "_".`,
        );
      }
      const group = trigger.group?.trim() || undefined;
      if (group && !isValidDiscordName(group)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          `Subcommand group "${group}" must be 1–32 lowercase letters, digits, "-" or "_".`,
        );
      }
      if (!isValidDiscordName(trigger.subcommand)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          `Subcommand name "${trigger.subcommand}" must be 1–32 lowercase letters, digits, "-" or "_".`,
        );
      }
      if (!isValidDescription(trigger.description)) {
        v.push(
          "error",
          trigger.description.trim() ? "discord_limit" : "missing_value",
          blockId,
          label,
          "Subcommand description must be 1–100 characters.",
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
            `Command "/${trigger.command}" cannot mix top-level actions and subcommands.`,
          );
        }
        const key = `${trigger.command}\0${group ?? ""}\0${trigger.subcommand}`;
        if (state.subcommands.has(key)) {
          v.push(
            "error",
            "structure",
            blockId,
            label,
            `Subcommand "${label}" is defined more than once.`,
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
            `Every subcommand of "/${trigger.command}" must be available in the same places.`,
          );
        }
        if (!group) {
          if (cmdMeta.groups.has(trigger.subcommand)) {
            v.push(
              "error",
              "structure",
              blockId,
              label,
              `Subcommand "${trigger.subcommand}" conflicts with a group on "/${trigger.command}".`,
            );
          }
          cmdMeta.subs.add(trigger.subcommand);
          if (cmdMeta.subs.size + cmdMeta.groups.size > DISCORD_LIMITS.MAX_OPTIONS) {
            v.push(
              "error",
              "discord_limit",
              blockId,
              label,
              `Command "/${trigger.command}" exceeds 25 subcommands/groups.`,
            );
          }
        } else {
          if (cmdMeta.subs.has(group)) {
            v.push(
              "error",
              "structure",
              blockId,
              label,
              `Group "${group}" conflicts with a subcommand on "/${trigger.command}".`,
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
              `Command "/${trigger.command}" exceeds 25 subcommands/groups.`,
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
          "Menu command name must be 1–32 characters.",
        );
      } else if (state.userCommands.has(trimmed)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          `User menu command "${trimmed}" is defined more than once.`,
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
          `Discord allows at most ${DISCORD_LIMITS.MAX_CONTEXT_COMMANDS} user menu commands.`,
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
          "Menu command name must be 1–32 characters.",
        );
      } else if (state.messageCommands.has(trimmed)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          `Message menu command "${trimmed}" is defined more than once.`,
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
          `Discord allows at most ${DISCORD_LIMITS.MAX_CONTEXT_COMMANDS} message menu commands.`,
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
          componentIdProblem(trigger.id, "Modal ID"),
        );
      } else if (state.modals.has(trigger.id)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          `Modal "${trigger.id}" is defined more than once.`,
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
          componentIdProblem(trigger.id, "Button ID"),
        );
      } else if (state.buttons.has(trigger.id)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          `Button "${trigger.id}" is defined more than once.`,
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
          componentIdProblem(trigger.id, "Select menu ID"),
        );
      } else if (state.selects.has(trigger.id)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          `Select menu "${trigger.id}" is defined more than once.`,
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
          "Searched text must be 1–200 characters.",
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
          `"${trigger.emoji}" is not a valid unicode emoji or custom name:id emoji.`,
        );
      }
      if (trigger.message_id && !isValidSnowflakeId(trigger.message_id)) {
        v.push(
          "error",
          "id",
          blockId,
          label,
          `"${trigger.message_id}" is not a valid Discord message ID (17–20 digits).`,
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
          `"${trigger.channel_id}" is not a valid Discord channel ID (17–20 digits).`,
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
          `"${trigger.rule_id}" is not a valid AutoMod rule ID (17–20 digits).`,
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
          "Scheduled triggers must run every 1 minute to 30 days.",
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
          "The scheduled Unix timestamp must be a positive whole number.",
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
          "The time must be between 00:00 and 23:59.",
        );
      }
      if (!isTimezone(timezone)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          `"${timezone}" is not a time zone. Use a name such as Europe/Paris.`,
        );
      }
      if (repeat.type === "weekly" && repeat.days.length === 0) {
        v.push("error", "missing_value", blockId, label, "Tick at least one day of the week.");
      }
      if (repeat.type === "monthly" && (repeat.day < 1 || repeat.day > 31)) {
        v.push(
          "error",
          "missing_value",
          blockId,
          label,
          "The day of the month must be between 1 and 31.",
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
          "Use a unique, static public HTTPS feed URL without a fragment.",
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
          `Custom event name "${trigger.name}" must be 1–32 lowercase letters, digits, "-" or "_".`,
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
          "A bot can have only one trigger for failed runs.",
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
          `Webhook name "${trigger.name}" must be 1–32 lowercase letters, digits, "-" or "_".`,
        );
      } else if (state.webhooks.has(trigger.name)) {
        v.push(
          "error",
          "structure",
          blockId,
          label,
          `Incoming webhook "${trigger.name}" is defined more than once.`,
        );
      } else {
        state.webhooks.add(trigger.name);
        if (state.webhooks.size > DISCORD_LIMITS.MAX_WEBHOOKS) {
          v.push(
            "error",
            "discord_limit",
            blockId,
            label,
            `A bot can have at most ${DISCORD_LIMITS.MAX_WEBHOOKS} incoming webhooks.`,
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
          "Enter a valid HTTP header name (for example x-hub-signature-256) for HMAC verification.",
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
          `Timestamp header "${tsHeader}" is not a valid HTTP header name.`,
        );
      }
      break;
    }
    default:
      break;
  }

  if (handler.actions.length === 0) {
    v.push("error", "missing_value", blockId, label, "This trigger needs at least one action.");
  }
}

/**
 * Checks the workspace against Discord's limits and the runtime's rules. `text` holds
 * the interface's words for the checks made on the canvas itself; the rest of the
 * messages describe blocks and stay as they are.
 */
/** What Discord would refuse, or show twice, in the translations of the commands. */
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
      `Subflow "${subflows[DISCORD_LIMITS.MAX_SUBFLOWS]?.name || "?"}"`,
      `A bot can have at most ${DISCORD_LIMITS.MAX_SUBFLOWS} subflows.`,
    );
  }

  const subflowsByName = new Map<string, SubflowEntry>();
  for (let i = 0; i < subflows.length; i += 1) {
    const subflow = subflows[i];
    const node = subflowNodes[i];
    if (!node) {
      continue;
    }
    const label = `Subflow "${subflow.name || "?"}"`;
    if (!isValidDiscordName(subflow.name)) {
      v.push(
        "error",
        "missing_value",
        node.defBlockId,
        label,
        `Subflow name "${subflow.name}" must be 1–32 lowercase letters, digits, "-" or "_".`,
      );
    } else if (subflowsByName.has(subflow.name)) {
      v.push(
        "error",
        "structure",
        node.defBlockId,
        label,
        `Subflow "${subflow.name}" is defined more than once.`,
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
        "This subflow needs at least one action.",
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
      `Subflow "${subflow.name || "?"}"`,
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
        `A bot can have at most ${DISCORD_LIMITS.MAX_HANDLERS} triggers.`,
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
        `Discord allows at most ${DISCORD_LIMITS.MAX_COMMANDS} slash commands per bot.`,
      );
    }
  }

  return v.issues;
}
