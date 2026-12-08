import type { ChannelFilter, CommandOption, CommandPermission, OptionKind } from "../types.ts";
import { DISCORD_LIMITS } from "./discordLimits.ts";
import { permissionValue } from "./permissions.ts";

export type SlashOptionNodeKind = OptionKind | "subcommand" | "subcommand_group";

export interface SlashChoiceDraft {
  name: string;
  value: string;
}

export interface SlashOptionDraft {
  name: string;
  description: string;
  kind: SlashOptionNodeKind;
  required: boolean;
  choices?: SlashChoiceDraft[];
  autocomplete?: boolean;
  min_value?: string;
  max_value?: string;
  min_length?: string;
  max_length?: string;
  channel_types?: number[];
  options?: SlashOptionDraft[];
}

export interface SlashCommandDraft {
  name: string;
  description: string;
  default_member_permissions?: string;
  contexts?: Array<0 | 1 | 2>;
  nsfw?: boolean;
  options: SlashOptionDraft[];
}

export interface DiscordCommandChoiceJson {
  name: string;
  value: string | number;
}

export interface DiscordCommandOptionJson {
  type: number;
  name: string;
  description: string;
  required?: boolean;
  choices?: DiscordCommandChoiceJson[];
  autocomplete?: boolean;
  min_value?: number;
  max_value?: number;
  min_length?: number;
  max_length?: number;
  channel_types?: number[];
  options?: DiscordCommandOptionJson[];
}

export interface DiscordSlashCommandJson {
  type: 1;
  name: string;
  description: string;
  options?: DiscordCommandOptionJson[];
  default_member_permissions?: string;
  contexts?: Array<0 | 1 | 2>;
  nsfw?: boolean;
}

export type SlashCommandErrorCode =
  | "invalid_command_type"
  | "invalid_name"
  | "invalid_description"
  | "invalid_permissions"
  | "invalid_contexts"
  | "too_many_options"
  | "mixed_subcommands"
  | "duplicate_option"
  | "required_after_optional"
  | "nested_group"
  | "subcommand_in_subcommand"
  | "option_in_group"
  | "empty_group"
  | "unknown_option_type"
  | "choices_unsupported"
  | "choices_autocomplete_conflict"
  | "too_many_choices"
  | "invalid_choice_name"
  | "invalid_choice_value"
  | "bounds_unsupported"
  | "invalid_bound"
  | "min_exceeds_max"
  | "channel_types_unsupported"
  | "invalid_channel_type"
  | "command_too_long";

export interface SlashCommandValidationError {
  path: string;
  code: SlashCommandErrorCode;
  value?: string | number;
}

export type SlashCommandJsonReadReason = "invalid_json" | "not_a_command";

export class SlashCommandJsonError extends Error {
  readonly reason: SlashCommandJsonReadReason;

  constructor(reason: SlashCommandJsonReadReason) {
    super(reason);
    this.reason = reason;
    this.name = "SlashCommandJsonError";
  }
}

export const OPTION_KIND_CODES: Record<SlashOptionNodeKind, number> = {
  subcommand: 1,
  subcommand_group: 2,
  string: 3,
  integer: 4,
  boolean: 5,
  user: 6,
  channel: 7,
  role: 8,
  mentionable: 9,
  number: 10,
  attachment: 11,
};

const CODE_TO_OPTION_KIND: Record<number, SlashOptionNodeKind> = {
  1: "subcommand",
  2: "subcommand_group",
  3: "string",
  4: "integer",
  5: "boolean",
  6: "user",
  7: "channel",
  8: "role",
  9: "mentionable",
  10: "number",
  11: "attachment",
};

export const DISCORD_CHANNEL_TYPE_CODES: ReadonlyArray<{
  code: number;
  disblock?: ChannelFilter;
}> = [
  { code: 0, disblock: "text" },
  { code: 2, disblock: "voice" },
  { code: 4, disblock: "category" },
  { code: 5, disblock: "announcement" },
  { code: 10 },
  { code: 11 },
  { code: 12 },
  { code: 13, disblock: "stage" },
  { code: 15, disblock: "forum" },
  { code: 16, disblock: "media" },
];

const CHANNEL_CODE_TO_DISBLOCK: Record<number, ChannelFilter> = {
  0: "text",
  2: "voice",
  4: "category",
  5: "announcement",
  13: "stage",
  15: "forum",
  16: "media",
};

export const COMMAND_PERMISSION_VALUES: Record<CommandPermission, string | undefined> = {
  everyone: undefined,
  manage_messages: permissionValue("MANAGE_MESSAGES").toString(),
  kick_members: permissionValue("KICK_MEMBERS").toString(),
  ban_members: permissionValue("BAN_MEMBERS").toString(),
  moderate_members: permissionValue("MODERATE_MEMBERS").toString(),
  manage_channels: permissionValue("MANAGE_CHANNELS").toString(),
  manage_roles: permissionValue("MANAGE_ROLES").toString(),
  manage_guild: permissionValue("MANAGE_GUILD").toString(),
  administrator: permissionValue("ADMINISTRATOR").toString(),
};

const PERMISSION_BY_BITFIELD = new Map<string, CommandPermission>(
  Object.entries(COMMAND_PERMISSION_VALUES).flatMap(([key, value]) =>
    value ? [[value, key as CommandPermission]] : [],
  ),
);

const NAME_RE = /^[a-z0-9_-]+$/;
const MIN_INT = -9_007_199_254_740_991;
const MAX_INT = 9_007_199_254_740_991;
const MAX_NUM = 9_007_199_254_740_992;

function charLength(value: string): number {
  return Array.from(value).length;
}

function scalarText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidCommandName(name: string): boolean {
  const len = charLength(name);
  return len >= 1 && len <= DISCORD_LIMITS.MAX_NAME_LEN && NAME_RE.test(name);
}

function isValidDescription(desc: string): boolean {
  const len = charLength(desc);
  return len >= 1 && len <= DISCORD_LIMITS.MAX_DESCRIPTION_LEN && desc.trim().length > 0;
}

function isSubKind(kind: SlashOptionNodeKind): boolean {
  return kind === "subcommand" || kind === "subcommand_group";
}

function isChoiceKind(kind: SlashOptionNodeKind): boolean {
  return kind === "string" || kind === "integer" || kind === "number";
}

function parseIntBound(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= MIN_INT && parsed <= MAX_INT ? parsed : null;
}

function parseNumBound(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && Math.abs(parsed) <= MAX_NUM ? parsed : null;
}

function parseStrLenBound(raw: string, allowZero: boolean): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) &&
    parsed <= DISCORD_LIMITS.MAX_OPTION_STRING_LENGTH &&
    (allowZero || parsed > 0)
    ? parsed
    : null;
}

function optionCharCount(option: SlashOptionDraft): number {
  const own = charLength(option.name) + charLength(option.description);
  const choices = (option.choices ?? []).reduce(
    (sum, choice) =>
      sum + charLength(choice.name) + (option.kind === "string" ? charLength(choice.value) : 0),
    0,
  );
  const nested = (option.options ?? []).reduce((sum, child) => sum + optionCharCount(child), 0);
  return own + choices + nested;
}

/** Combined character count Discord enforces against its 4,000-character command budget. */
export function commandCharCount(cmd: SlashCommandDraft): number {
  return (
    charLength(cmd.name) +
    charLength(cmd.description) +
    cmd.options.reduce((sum, opt) => sum + optionCharCount(opt), 0)
  );
}

function validateValueOption(
  option: SlashOptionDraft,
  path: string,
  errors: SlashCommandValidationError[],
): void {
  const choices = option.choices ?? [];
  const hasChoices = choices.length > 0;
  const hasAutocomplete = option.autocomplete === true;

  if ((hasChoices || hasAutocomplete) && !isChoiceKind(option.kind)) {
    errors.push({
      path: `${path}.${hasChoices ? "choices" : "autocomplete"}`,
      code: "choices_unsupported",
    });
  } else {
    if (hasChoices && hasAutocomplete) {
      errors.push({ path: `${path}.autocomplete`, code: "choices_autocomplete_conflict" });
    }
    if (choices.length > DISCORD_LIMITS.MAX_CHOICES) {
      errors.push({
        path: `${path}.choices`,
        code: "too_many_choices",
        value: DISCORD_LIMITS.MAX_CHOICES,
      });
    }
    choices.forEach((choice, idx) => {
      const choicePath = `${path}.choices[${idx}]`;
      const nameLen = charLength(choice.name);
      if (nameLen === 0 || nameLen > DISCORD_LIMITS.MAX_CHOICE_NAME_LEN || !choice.name.trim()) {
        errors.push({
          path: `${choicePath}.name`,
          code: "invalid_choice_name",
          value: DISCORD_LIMITS.MAX_CHOICE_NAME_LEN,
        });
      }
      const val = choice.value;
      const trimmed = val.trim();
      if (!trimmed) {
        errors.push({ path: `${choicePath}.value`, code: "invalid_choice_value" });
      } else if (option.kind === "string") {
        if (charLength(val) > DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN) {
          errors.push({
            path: `${choicePath}.value`,
            code: "invalid_choice_value",
            value: DISCORD_LIMITS.MAX_CHOICE_VALUE_LEN,
          });
        }
      } else if (option.kind === "integer") {
        if (parseIntBound(trimmed) === null) {
          errors.push({ path: `${choicePath}.value`, code: "invalid_choice_value" });
        }
      } else if (option.kind === "number") {
        if (parseNumBound(trimmed) === null) {
          errors.push({ path: `${choicePath}.value`, code: "invalid_choice_value" });
        }
      }
    });
  }

  const hasValueBounds =
    (option.min_value !== undefined && option.min_value.trim() !== "") ||
    (option.max_value !== undefined && option.max_value.trim() !== "");
  const hasLengthBounds =
    (option.min_length !== undefined && option.min_length.trim() !== "") ||
    (option.max_length !== undefined && option.max_length.trim() !== "");

  if (hasValueBounds && option.kind !== "integer" && option.kind !== "number") {
    errors.push({ path: `${path}.min_value`, code: "bounds_unsupported" });
  } else if (hasValueBounds) {
    const parse = option.kind === "integer" ? parseIntBound : parseNumBound;
    const min = option.min_value?.trim() ? parse(option.min_value) : undefined;
    const max = option.max_value?.trim() ? parse(option.max_value) : undefined;
    if (option.min_value?.trim() && min === null) {
      errors.push({ path: `${path}.min_value`, code: "invalid_bound" });
    }
    if (option.max_value?.trim() && max === null) {
      errors.push({ path: `${path}.max_value`, code: "invalid_bound" });
    }
    if (min !== null && min !== undefined && max !== null && max !== undefined && min > max) {
      errors.push({ path: `${path}.min_value`, code: "min_exceeds_max" });
    }
  }

  if (hasLengthBounds && option.kind !== "string") {
    errors.push({ path: `${path}.min_length`, code: "bounds_unsupported" });
  } else if (hasLengthBounds) {
    const min = option.min_length?.trim() ? parseStrLenBound(option.min_length, true) : undefined;
    const max = option.max_length?.trim() ? parseStrLenBound(option.max_length, false) : undefined;
    if (option.min_length?.trim() && min === null) {
      errors.push({ path: `${path}.min_length`, code: "invalid_bound" });
    }
    if (option.max_length?.trim() && max === null) {
      errors.push({ path: `${path}.max_length`, code: "invalid_bound" });
    }
    if (min !== null && min !== undefined && max !== null && max !== undefined && min > max) {
      errors.push({ path: `${path}.min_length`, code: "min_exceeds_max" });
    }
  }

  if (option.channel_types && option.channel_types.length > 0) {
    if (option.kind !== "channel") {
      errors.push({ path: `${path}.channel_types`, code: "channel_types_unsupported" });
    } else if (option.channel_types.some((code) => !Number.isInteger(code) || code < 0)) {
      errors.push({ path: `${path}.channel_types`, code: "invalid_channel_type" });
    }
  }
}

function validateOptionList(
  options: SlashOptionDraft[],
  basePath: string,
  depth: 0 | 1 | 2,
  errors: SlashCommandValidationError[],
): void {
  if (options.length > DISCORD_LIMITS.MAX_OPTIONS) {
    errors.push({
      path: basePath,
      code: "too_many_options",
      value: DISCORD_LIMITS.MAX_OPTIONS,
    });
  }

  const seenNames = new Set<string>();
  const hasSubAtRoot = depth === 0 && options.some((opt) => isSubKind(opt.kind));
  let optionalSeen = false;

  options.forEach((option, index) => {
    const optPath = `${basePath}[${index}]`;
    if (!isValidCommandName(option.name)) {
      errors.push({ path: `${optPath}.name`, code: "invalid_name" });
    } else if (seenNames.has(option.name)) {
      errors.push({ path: `${optPath}.name`, code: "duplicate_option", value: option.name });
    } else {
      seenNames.add(option.name);
    }

    if (!isValidDescription(option.description)) {
      errors.push({ path: `${optPath}.description`, code: "invalid_description" });
    }

    if (depth === 0) {
      if (hasSubAtRoot && !isSubKind(option.kind)) {
        errors.push({ path: `${optPath}.type`, code: "mixed_subcommands" });
        return;
      }
      if (option.kind === "subcommand_group") {
        const children = option.options ?? [];
        if (children.length === 0) {
          errors.push({ path: `${optPath}.options`, code: "empty_group" });
        } else {
          validateOptionList(children, `${optPath}.options`, 1, errors);
        }
        return;
      }
      if (option.kind === "subcommand") {
        validateOptionList(option.options ?? [], `${optPath}.options`, 2, errors);
        return;
      }
    } else if (depth === 1) {
      if (option.kind === "subcommand_group") {
        errors.push({ path: `${optPath}.type`, code: "nested_group" });
        return;
      }
      if (option.kind !== "subcommand") {
        errors.push({ path: `${optPath}.type`, code: "option_in_group" });
        return;
      }
      validateOptionList(option.options ?? [], `${optPath}.options`, 2, errors);
      return;
    } else {
      if (isSubKind(option.kind)) {
        errors.push({ path: `${optPath}.type`, code: "subcommand_in_subcommand" });
        return;
      }
    }

    if (option.required && optionalSeen) {
      errors.push({
        path: `${optPath}.required`,
        code: "required_after_optional",
        value: option.name,
      });
    }
    optionalSeen ||= !option.required;
    validateValueOption(option, optPath, errors);
  });
}

/** Validates a `CHAT_INPUT` slash command and returns every error with its JSON path. */
export function validateSlashCommand(cmd: SlashCommandDraft): SlashCommandValidationError[] {
  const errors: SlashCommandValidationError[] = [];

  if (!isValidCommandName(cmd.name)) {
    errors.push({ path: "name", code: "invalid_name" });
  }
  if (!isValidDescription(cmd.description)) {
    errors.push({ path: "description", code: "invalid_description" });
  }
  if (
    cmd.default_member_permissions !== undefined &&
    cmd.default_member_permissions.trim() !== ""
  ) {
    const trimmed = cmd.default_member_permissions.trim();
    if (!/^\d+$/.test(trimmed) || BigInt(trimmed) > 0xffff_ffff_ffff_ffffn) {
      errors.push({ path: "default_member_permissions", code: "invalid_permissions" });
    }
  }
  if (cmd.contexts) {
    const valid =
      cmd.contexts.every((c) => c === 0 || c === 1 || c === 2) &&
      new Set(cmd.contexts).size === cmd.contexts.length;
    if (!valid) {
      errors.push({ path: "contexts", code: "invalid_contexts" });
    }
  }

  validateOptionList(cmd.options, "options", 0, errors);

  if (commandCharCount(cmd) > DISCORD_LIMITS.MAX_COMMAND_TOTAL_LEN) {
    errors.push({
      path: "$",
      code: "command_too_long",
      value: DISCORD_LIMITS.MAX_COMMAND_TOTAL_LEN,
    });
  }

  return errors;
}

function optionToJson(option: SlashOptionDraft): DiscordCommandOptionJson {
  const base: DiscordCommandOptionJson = {
    type: OPTION_KIND_CODES[option.kind],
    name: option.name,
    description: option.description,
  };

  if (option.kind === "subcommand" || option.kind === "subcommand_group") {
    return {
      ...base,
      options: (option.options ?? []).map(optionToJson),
    };
  }

  if (option.required) {
    base.required = true;
  }
  if (option.autocomplete) {
    base.autocomplete = true;
  } else if (option.choices && option.choices.length > 0 && isChoiceKind(option.kind)) {
    base.choices = option.choices.map((choice) => {
      if (option.kind === "integer" || option.kind === "number") {
        const parsed = Number(choice.value.trim());
        return {
          name: choice.name,
          value: Number.isFinite(parsed) ? parsed : choice.value,
        };
      }
      return { name: choice.name, value: choice.value };
    });
  }

  if (option.kind === "integer" || option.kind === "number") {
    if (option.min_value?.trim()) {
      const parsed = Number(option.min_value.trim());
      if (Number.isFinite(parsed)) {
        base.min_value = parsed;
      }
    }
    if (option.max_value?.trim()) {
      const parsed = Number(option.max_value.trim());
      if (Number.isFinite(parsed)) {
        base.max_value = parsed;
      }
    }
  }
  if (option.kind === "string") {
    if (option.min_length?.trim()) {
      const parsed = Number(option.min_length.trim());
      if (Number.isInteger(parsed)) {
        base.min_length = parsed;
      }
    }
    if (option.max_length?.trim()) {
      const parsed = Number(option.max_length.trim());
      if (Number.isInteger(parsed)) {
        base.max_length = parsed;
      }
    }
  }
  if (option.kind === "channel" && option.channel_types && option.channel_types.length > 0) {
    base.channel_types = [...option.channel_types];
  }

  return base;
}

/** Exports the command as Discord's `CHAT_INPUT` application command JSON. */
export function slashCommandToJson(cmd: SlashCommandDraft): DiscordSlashCommandJson {
  const json: DiscordSlashCommandJson = {
    type: 1,
    name: cmd.name,
    description: cmd.description,
  };
  if (cmd.options.length > 0) {
    json.options = cmd.options.map(optionToJson);
  }
  if (cmd.default_member_permissions?.trim()) {
    json.default_member_permissions = cmd.default_member_permissions.trim();
  }
  if (cmd.contexts && cmd.contexts.length > 0) {
    json.contexts = [...cmd.contexts];
  }
  if (cmd.nsfw) {
    json.nsfw = true;
  }
  return json;
}

/** Body expected by `PUT /applications/{id}/commands`. */
export function slashCommandPutBodyJson(cmd: SlashCommandDraft): [DiscordSlashCommandJson] {
  return [slashCommandToJson(cmd)];
}

/** Builds a `curl` command for `PUT /applications/{id}/commands`. */
export function slashCommandCurl(
  cmd: SlashCommandDraft,
  applicationId = "{application_id}",
): string {
  const id = applicationId.trim() || "{application_id}";
  const body = JSON.stringify(slashCommandPutBodyJson(cmd), null, 2).replaceAll("'", "'\\''");
  return [
    `curl -X PUT "https://discord.com/api/v10/applications/${id}/commands" \\`,
    `  -H "Authorization: Bot YOUR_BOT_TOKEN" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '${body}'`,
  ].join("\n");
}

function optionFromRawJson(
  raw: unknown,
  path: string,
  rawErrors: SlashCommandValidationError[],
): SlashOptionDraft {
  if (!isRecord(raw)) {
    rawErrors.push({ path, code: "unknown_option_type" });
    return { name: "", description: "", kind: "string", required: false };
  }
  const typeCode = typeof raw.type === "number" ? raw.type : -1;
  const kind = CODE_TO_OPTION_KIND[typeCode];
  if (!kind) {
    rawErrors.push({
      path: `${path}.type`,
      code: "unknown_option_type",
      value: scalarText(raw.type) ?? typeof raw.type,
    });
  }
  const resolvedKind: SlashOptionNodeKind = kind ?? "string";
  const choices = Array.isArray(raw.choices)
    ? raw.choices.filter(isRecord).map((c) => ({
        name: typeof c.name === "string" ? c.name : "",
        value: typeof c.value === "string" || typeof c.value === "number" ? String(c.value) : "",
      }))
    : undefined;

  const options = Array.isArray(raw.options)
    ? raw.options.map((child, idx) =>
        optionFromRawJson(child, `${path}.options[${idx}]`, rawErrors),
      )
    : undefined;

  const minVal = scalarText(raw.min_value);
  const maxVal = scalarText(raw.max_value);
  const minLen = scalarText(raw.min_length);
  const maxLen = scalarText(raw.max_length);

  return {
    name: typeof raw.name === "string" ? raw.name : "",
    description: typeof raw.description === "string" ? raw.description : "",
    kind: resolvedKind,
    required: raw.required === true,
    ...(choices ? { choices } : {}),
    ...(raw.autocomplete === true ? { autocomplete: true } : {}),
    ...(minVal !== undefined ? { min_value: minVal } : {}),
    ...(maxVal !== undefined ? { max_value: maxVal } : {}),
    ...(minLen !== undefined ? { min_length: minLen } : {}),
    ...(maxLen !== undefined ? { max_length: maxLen } : {}),
    ...(Array.isArray(raw.channel_types)
      ? {
          channel_types: raw.channel_types.filter(
            (code): code is number => typeof code === "number",
          ),
        }
      : {}),
    ...(options ? { options } : {}),
  };
}

/**
 * Parses and validates pasted JSON for a `CHAT_INPUT` slash command (accepts either one
 * command object or the array exported for `PUT /applications/{id}/commands`).
 */
export function parseSlashCommandJson(source: string): {
  command: SlashCommandDraft;
  errors: SlashCommandValidationError[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new SlashCommandJsonError("invalid_json");
  }

  let target: unknown = parsed;
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      throw new SlashCommandJsonError("not_a_command");
    }
    target = parsed[0];
  }
  if (!isRecord(target)) {
    throw new SlashCommandJsonError("not_a_command");
  }

  const rawErrors: SlashCommandValidationError[] = [];
  if (target.type !== undefined && target.type !== 1) {
    rawErrors.push({
      path: "type",
      code: "invalid_command_type",
      value: scalarText(target.type) ?? typeof target.type,
    });
  }

  let contexts: Array<0 | 1 | 2> | undefined;
  if (target.contexts !== undefined) {
    if (Array.isArray(target.contexts)) {
      const valid = target.contexts.every((c) => c === 0 || c === 1 || c === 2);
      if (!valid) {
        rawErrors.push({ path: "contexts", code: "invalid_contexts" });
      }
      contexts = target.contexts.filter((c): c is 0 | 1 | 2 => c === 0 || c === 1 || c === 2);
    } else {
      rawErrors.push({ path: "contexts", code: "invalid_contexts" });
    }
  }

  const options = Array.isArray(target.options)
    ? target.options.map((opt, idx) => optionFromRawJson(opt, `options[${idx}]`, rawErrors))
    : [];

  const command: SlashCommandDraft = {
    name: typeof target.name === "string" ? target.name : "",
    description: typeof target.description === "string" ? target.description : "",
    ...(typeof target.default_member_permissions === "string"
      ? { default_member_permissions: target.default_member_permissions }
      : {}),
    ...(contexts ? { contexts } : {}),
    ...(target.nsfw === true ? { nsfw: true } : {}),
    options,
  };

  const errors = [...rawErrors, ...validateSlashCommand(command)];
  const deduped: SlashCommandValidationError[] = [];
  const seen = new Set<string>();
  for (const err of errors) {
    const key = `${err.path}:${err.code}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(err);
    }
  }
  return { command, errors: deduped };
}

export type SlashSubcommandTriggerSpec = {
  command: string;
  group?: string;
  subcommand: string;
  description: string;
  options: CommandOption[];
};

export type PendingCommandSpec =
  | {
      kind: "slash_command";
      name: string;
      description: string;
      default_permission?: CommandPermission;
      options: CommandOption[];
    }
  | {
      kind: "slash_subcommand";
      triggers: SlashSubcommandTriggerSpec[];
    };

export type DroppedCommandEditorField =
  | "contexts"
  | "nsfw"
  | "autocomplete"
  | "default_member_permissions"
  | "channel_types"
  | "root_description";

function toCommandOption(opt: SlashOptionDraft): CommandOption {
  const channelTypes = opt.channel_types
    ?.map((code) => CHANNEL_CODE_TO_DISBLOCK[code])
    .filter((ch): ch is ChannelFilter => ch !== undefined);

  return {
    name: opt.name,
    description: opt.description,
    kind: opt.kind as OptionKind,
    required: opt.required,
    ...(opt.choices && opt.choices.length > 0 ? { choices: opt.choices } : {}),
    ...(opt.min_value?.trim() ? { min_value: opt.min_value.trim() } : {}),
    ...(opt.max_value?.trim() ? { max_value: opt.max_value.trim() } : {}),
    ...(opt.min_length?.trim() ? { min_length: opt.min_length.trim() } : {}),
    ...(opt.max_length?.trim() ? { max_length: opt.max_length.trim() } : {}),
    ...(channelTypes && channelTypes.length > 0 ? { channel_types: channelTypes } : {}),
  };
}

/** Converts a slash command draft to the `PendingCommandSpec` the editor inserts. */
export function toPendingCommandSpec(cmd: SlashCommandDraft): PendingCommandSpec {
  const hasSubs = cmd.options.some((opt) => isSubKind(opt.kind));
  if (!hasSubs) {
    const perm = cmd.default_member_permissions?.trim()
      ? PERMISSION_BY_BITFIELD.get(cmd.default_member_permissions.trim())
      : undefined;
    return {
      kind: "slash_command",
      name: cmd.name,
      description: cmd.description,
      ...(perm ? { default_permission: perm } : {}),
      options: cmd.options.filter((opt) => !isSubKind(opt.kind)).map(toCommandOption),
    };
  }

  const triggers: SlashSubcommandTriggerSpec[] = [];
  for (const opt of cmd.options) {
    if (opt.kind === "subcommand") {
      triggers.push({
        command: cmd.name,
        subcommand: opt.name,
        description: opt.description,
        options: (opt.options ?? []).filter((o) => !isSubKind(o.kind)).map(toCommandOption),
      });
    } else if (opt.kind === "subcommand_group") {
      for (const sub of opt.options ?? []) {
        if (sub.kind === "subcommand") {
          triggers.push({
            command: cmd.name,
            group: opt.name,
            subcommand: sub.name,
            description: sub.description,
            options: (sub.options ?? []).filter((o) => !isSubKind(o.kind)).map(toCommandOption),
          });
        }
      }
    }
  }
  return { kind: "slash_subcommand", triggers };
}

/** Lists fields present on `cmd` that Disblock's block editor does not store. */
export function droppedCommandEditorFields(cmd: SlashCommandDraft): DroppedCommandEditorField[] {
  const dropped = new Set<DroppedCommandEditorField>();
  const hasSubs = cmd.options.some((opt) => isSubKind(opt.kind));

  if (cmd.contexts && cmd.contexts.length > 0) {
    dropped.add("contexts");
  }
  if (cmd.nsfw) {
    dropped.add("nsfw");
  }
  if (hasSubs) {
    dropped.add("root_description");
    if (cmd.default_member_permissions?.trim()) {
      dropped.add("default_member_permissions");
    }
  } else if (
    cmd.default_member_permissions?.trim() &&
    !PERMISSION_BY_BITFIELD.has(cmd.default_member_permissions.trim())
  ) {
    dropped.add("default_member_permissions");
  }

  const walk = (options: SlashOptionDraft[]) => {
    for (const opt of options) {
      if (opt.autocomplete) {
        dropped.add("autocomplete");
      }
      if (opt.channel_types?.some((code) => !(code in CHANNEL_CODE_TO_DISBLOCK))) {
        dropped.add("channel_types");
      }
      if (opt.options) {
        walk(opt.options);
      }
    }
  };
  walk(cmd.options);

  return [...dropped];
}

const VALID_OPTION_KINDS = new Set<OptionKind>([
  "string",
  "integer",
  "number",
  "boolean",
  "user",
  "channel",
  "role",
  "mentionable",
  "attachment",
]);

function isCommandOption(value: unknown): value is CommandOption {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.name === "string" &&
    typeof value.description === "string" &&
    typeof value.kind === "string" &&
    VALID_OPTION_KINDS.has(value.kind as OptionKind) &&
    typeof value.required === "boolean" &&
    (value.choices === undefined ||
      (Array.isArray(value.choices) &&
        value.choices.every(
          (c) => isRecord(c) && typeof c.name === "string" && typeof c.value === "string",
        )))
  );
}

/** Type guard for a pending slash command import read from session storage. */
export function isPendingCommandSpec(value: unknown): value is PendingCommandSpec {
  if (!isRecord(value)) {
    return false;
  }
  if (value.kind === "slash_command") {
    return (
      typeof value.name === "string" &&
      typeof value.description === "string" &&
      (value.default_permission === undefined || typeof value.default_permission === "string") &&
      Array.isArray(value.options) &&
      value.options.every(isCommandOption)
    );
  }
  if (value.kind === "slash_subcommand") {
    return (
      Array.isArray(value.triggers) &&
      value.triggers.length > 0 &&
      value.triggers.every(
        (t) =>
          isRecord(t) &&
          typeof t.command === "string" &&
          (t.group === undefined || typeof t.group === "string") &&
          typeof t.subcommand === "string" &&
          typeof t.description === "string" &&
          Array.isArray(t.options) &&
          t.options.every(isCommandOption),
      )
    );
  }
  return false;
}
