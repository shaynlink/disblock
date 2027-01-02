import type * as Blockly from "blockly";
import { type BotCanvas, canvasFilename, programCanvas } from "../canvas/canvas.ts";
import { botCanvases } from "./botCanvases.ts";
import { canvasSlotInput } from "./collectionSlots.ts";
import { CONTEXT_FIELDS } from "./placeholders.ts";
import { type TextPart, blockTranslations } from "./translations.ts";
import { splitChoices } from "./choicesField.ts";
import { collectionBranches, collectionSlots } from "./collectionSlots.ts";
import { CALENDAR_REPEATS, WEEKDAYS, weekdayField } from "./calendar.ts";
import { type OptionLimit, optionTakes } from "./optionKinds.ts";
import { typedSlotNumber } from "./typedValue.ts";
import type {
  AttachmentSpec,
  BotIntents,
  ButtonSpec,
  ButtonStyle,
  ChannelFilter,
  ChannelPermissionPreset,
  DiscordReadKind,
  CommandOption,
  CommandOptionChoice,
  CommandPermission,
  CompareOp,
  ComponentRow,
  DateFormat,
  DatePart,
  DateUnit,
  Embed,
  EmbedAuthor,
  EmbedField,
  EmbedFooter,
  EntitySelectKind,
  ErrorLocation,
  Expr,
  ExpressionEventKind,
  GuildChannelKind,
  Handler,
  HttpMethod,
  ImageSpec,
  Localizations,
  MathOp,
  MentionKind,
  MessageTransferKind,
  NumberBinaryOp,
  NumberUnaryOp,
  ModalInputSpec,
  OptionKind,
  PermissionTargetKind,
  PollAnswerSpec,
  PollSpec,
  Program,
  RoleChangeAction,
  CalendarRepeat,
  ScheduleUnit,
  ScheduledEventKind,
  Scope,
  SectionAccessory,
  SelectOption,
  StageEventKind,
  Statement,
  Subflow,
  TargetField,
  TextInputStyle,
  HashAlgorithm,
  HmacAlgorithm,
  SignatureEncoding,
  UrlPart,
  TextBase,
  TextTransformOp,
  TimestampStyle,
  Trigger,
  VoiceModAction,
  WebhookSignatureAlgorithm,
  WarningFormat,
} from "../types.ts";
import { say } from "./wording.ts";

/** A block the program cannot be built from, to point the user at. */
export class GenerateError extends Error {
  readonly blockId: string;

  constructor(message: string, blockId: string) {
    super(message);
    this.name = "GenerateError";
    this.blockId = blockId;
  }
}

export interface ExprNode {
  blockId: string;
  children: ExprNode[];
}

export interface EmbedNode {
  blockId: string;
  titleUrlBlockId?: string;
  authorBlockId?: string;
  footerBlockId?: string;
  thumbnailBlockId?: string;
  imageBlockId?: string;
  fieldBlockIds: string[];
}

export interface ComponentRowNode {
  blockId: string;
  buttonBlockIds?: string[];
  /** The options of a menu, or the images of a gallery. */
  optionBlockIds?: string[];
  /** What a container holds. */
  children?: ComponentRowNode[];
}

export interface StatementNode {
  blockId: string;
  expr?: ExprNode;
  /** Additional value sockets when a statement has more than one expression. */
  exprs?: ExprNode[];
  then?: StatementNode[];
  else?: StatementNode[];
  /** The actions of each case of a switch, whose values are in `exprs`. */
  cases?: StatementNode[][];
  embeds?: EmbedNode[];
  components?: ComponentRowNode[];
  pollBlockId?: string;
  pollAnswerBlockIds?: string[];
  attachmentBlockIds?: string[];
  /** The values each attached canvas is given, by argument. */
  attachmentArgs?: Record<string, ExprNode>[];
  modalInputBlockIds?: string[];
}

export interface HandlerNode {
  triggerBlockId: string;
  optionBlockIds: string[];
  actions: StatementNode[];
}

export interface SubflowNode {
  defBlockId: string;
  actions: StatementNode[];
}

export interface ProgramMap {
  handlers: HandlerNode[];
  subflows?: SubflowNode[];
  /** The canvases the program sends, as the editor holds them. */
  canvases?: BotCanvas[];
}

export interface MissingIntent {
  intent: "members" | "message_content";
  label: string;
  blockId: string;
  message: string;
}

const OPTION_KINDS: readonly OptionKind[] = [
  "string",
  "integer",
  "number",
  "boolean",
  "user",
  "channel",
  "role",
  "mentionable",
  "attachment",
];

function calendarRepeat(block: Blockly.Block): CalendarRepeat {
  const type = oneOf(block, "REPEAT", CALENDAR_REPEATS);
  switch (type) {
    case "daily":
      return { type };
    case "weekly":
      return {
        type,
        days: WEEKDAYS.filter((day) => block.getFieldValue(weekdayField(day)) === "TRUE"),
      };
    case "monthly":
      return { type, day: Math.trunc(num(block, "DAY")) };
  }
}

const SCHEDULE_UNITS: readonly ScheduleUnit[] = ["minutes", "hours", "days"];
const SCHEDULED_EVENT_KINDS: readonly ScheduledEventKind[] = [
  "create",
  "update",
  "delete",
  "user_add",
  "user_remove",
];
const STAGE_EVENT_KINDS: readonly StageEventKind[] = ["create", "update", "delete"];
const EXPRESSION_EVENT_KINDS: readonly ExpressionEventKind[] = ["emojis", "stickers"];
const BUTTON_STYLES: readonly ButtonStyle[] = ["primary", "secondary", "success", "danger"];
const ENTITY_SELECT_KINDS: readonly EntitySelectKind[] = ["user", "role", "mentionable", "channel"];
const CHANNEL_FILTERS: readonly ChannelFilter[] = [
  "text",
  "voice",
  "announcement",
  "forum",
  "stage",
  "category",
  "media",
];
/** How many seconds the units of a timeout last. */
export const TIMEOUT_UNITS = { minutes: 60, seconds: 1, hours: 3600, days: 86_400 } as const;
const TIMEOUT_UNIT_NAMES = Object.keys(TIMEOUT_UNITS) as readonly (keyof typeof TIMEOUT_UNITS)[];
const TEXT_INPUT_STYLES: readonly TextInputStyle[] = ["short", "paragraph"];
const GUILD_CHANNEL_KINDS: readonly GuildChannelKind[] = [
  "text",
  "voice",
  "announcement",
  "forum",
  "category",
];
const PERMISSION_TARGET_KINDS: readonly PermissionTargetKind[] = ["role", "member"];
const CHANNEL_PERMISSION_PRESETS: readonly ChannelPermissionPreset[] = [
  "allow_view_send",
  "deny_view",
  "deny_send",
  "allow_voice",
  "deny_voice",
  "reset",
];
const VOICE_MOD_ACTIONS: readonly VoiceModAction[] = [
  "mute",
  "unmute",
  "deafen",
  "undeafen",
  "disconnect",
  "move",
];
const ROLE_CHANGE_ACTIONS: readonly RoleChangeAction[] = ["add", "remove"];
const TARGET_FIELDS: readonly TargetField[] = [
  "id",
  "mention",
  "name",
  "content",
  "author_id",
  "author_mention",
];
const MENTION_KINDS: readonly MentionKind[] = ["user", "channel", "role"];
const SCOPES: readonly Scope[] = [
  "local",
  "bot",
  "guild",
  "channel",
  "member",
  "user",
  "message",
  "server",
];
const HTTP_METHODS: readonly HttpMethod[] = ["get", "post", "put", "patch", "delete"];
const WARNING_FORMATS: readonly WarningFormat[] = ["lines", "details"];
const DISCORD_READ_KINDS: readonly DiscordReadKind[] = [
  "guild",
  "channel",
  "member",
  "user",
  "role",
  "message",
  "attachment",
  "invite",
  "emoji",
  "sticker",
  "channels",
  "members",
  "roles",
  "messages",
  "invites",
  "emojis",
  "stickers",
  "find_channel",
  "find_member",
  "find_role",
  "member_count",
  "online_member_count",
  "channel_permissions",
  "role_hierarchy",
];
const MESSAGE_TRANSFER_KINDS: readonly MessageTransferKind[] = ["quote", "copy", "forward"];
const WEBHOOK_SIGNATURE_ALGORITHMS: readonly WebhookSignatureAlgorithm[] = [
  "none",
  "hmac_sha256_hex",
  "hmac_sha256_base64",
  "hmac_sha256_timestamp",
];
const MATH_OPS: readonly MathOp[] = ["add", "subtract", "multiply", "divide", "modulo"];
const NUMBER_UNARY_OPS: readonly NumberUnaryOp[] = ["abs", "round", "floor", "ceil", "sqrt", "log"];
const NUMBER_BINARY_OPS: readonly NumberBinaryOp[] = [
  "power",
  "min",
  "max",
  "percentage",
  "percent_of",
];
const COMPARE_OPS: readonly CompareOp[] = [
  "equal",
  "not_equal",
  "less",
  "less_or_equal",
  "greater",
  "greater_or_equal",
  "contains",
  "starts_with",
  "ends_with",
];
const TEXT_TRANSFORM_OPS: readonly TextTransformOp[] = [
  "length",
  "uppercase",
  "lowercase",
  "trim",
  "capitalize",
  "title_case",
  "reverse",
  "url_encode",
  "url_decode",
  "base64_encode",
  "base64_decode",
  "sha256",
  "escape_markdown",
  "escape_mentions",
  "strip_mentions",
  "strip_markdown",
  "sanitize_text",
  "truncate_discord_message",
];
/** The blocks that are one text operation each, rather than a choice of "change a text". */
export const TEXT_OP_BLOCKS: ReadonlyMap<string, TextTransformOp> = new Map([
  ["value_html_to_markdown", "html_to_markdown"],
  ["value_markdown_to_html", "markdown_to_html"],
  ["value_strip_html", "strip_html"],
  ["value_decode_html", "decode_html"],
  ["value_escape_html", "escape_html"],
  ["value_slug", "slug"],
  ["value_remove_accents", "remove_accents"],
]);
export const TEXT_CASES: readonly TextTransformOp[] = ["camel_case", "snake_case", "kebab_case"];
const HASH_ALGORITHMS: readonly HashAlgorithm[] = ["md5", "sha1", "sha256", "sha512", "crc32"];
const HMAC_ALGORITHMS: readonly HmacAlgorithm[] = ["sha256", "sha512"];
const SIGNATURE_ENCODINGS: readonly SignatureEncoding[] = ["hex", "base64"];
const URL_PARTS: readonly UrlPart[] = ["domain", "path", "last_segment"];
const TEXT_BASES: readonly TextBase[] = [
  "base2",
  "base8",
  "base10",
  "base16",
  "base32",
  "base58",
  "base64",
  "base64_url",
];
const TIMESTAMP_STYLES: readonly TimestampStyle[] = [
  "relative",
  "short_time",
  "long_time",
  "short_date",
  "long_date",
  "short_date_time",
  "long_date_time",
];
const DATE_UNITS: readonly DateUnit[] = ["seconds", "minutes", "hours", "days"];
const DATE_PARTS: readonly DatePart[] = ["day", "month", "year", "hour", "minute", "weekday"];
const DATE_FORMATS: readonly DateFormat[] = ["iso", "date", "time", "date_time"];

function text(block: Blockly.Block, field: string): string {
  return String(block.getFieldValue(field) ?? "");
}

function optionalText(block: Blockly.Block, field: string): string | undefined {
  const value = text(block, field).trim();
  return value ? value : undefined;
}

function num(block: Blockly.Block, field: string): number {
  return Number(block.getFieldValue(field) ?? 0);
}

function optionalInteger(block: Blockly.Block, field: string): number | undefined {
  const raw = block.getFieldValue(field);
  if (raw === null || raw === undefined || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.trunc(value) : undefined;
}

function checked(block: Blockly.Block, field: string): boolean {
  return block.getFieldValue(field) === "TRUE";
}

/** The field's value if it is one of `allowed`, so a stale workspace cannot inject anything else. */
function optionalBool(block: Blockly.Block, field: string): boolean | undefined {
  const raw = block.getFieldValue(field);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return undefined;
}

function oneOf<T extends string>(block: Blockly.Block, field: string, allowed: readonly T[]): T {
  const value = text(block, field);
  const match = allowed.find((candidate) => candidate === value);
  if (!match) {
    throw new GenerateError(
      say(
        'Pick a value in this block\'s "{field}" list.',
        "Choisissez une valeur dans la liste « {field} » de ce bloc.",
        { field: field.toLowerCase() },
      ),
      block.id,
    );
  }
  return match;
}

/** How long a thread stays open without messages; nothing when its channel decides. */
function readArchive(block: Blockly.Block): { auto_archive_minutes?: number } {
  return text(block, "ARCHIVE") === "default"
    ? {}
    : { auto_archive_minutes: Math.trunc(num(block, "ARCHIVE")) };
}

/** The kinds of channels picked in a field; empty when it lets every kind through. */
function readChannelTypes(block: Blockly.Block, field: string): ChannelFilter[] {
  return splitChoices(text(block, field)).map((entry) => {
    const match = CHANNEL_FILTERS.find((filter) => filter === entry);
    if (!match) {
      throw new GenerateError(
        `Unknown channel type "${entry}". Use text, voice, announcement, forum, stage, category, or media.`,
        block.id,
      );
    }
    return match;
  });
}

/** Enabled blocks stacked under `input`, top to bottom. */
function stack(block: Blockly.Block, input: string): Blockly.Block[] {
  if (!block.getInput(input)) {
    return [];
  }
  const blocks: Blockly.Block[] = [];
  for (let current = block.getInputTargetBlock(input); current; current = current.getNextBlock()) {
    if (current.isEnabled()) {
      blocks.push(current);
    }
  }
  return blocks;
}

/**
 * Editor organisation blocks carry no runtime behaviour. Regions flatten their
 * contents so a workspace can be annotated and collapsed without changing the
 * program that is sent to the server.
 */
function readStatements(
  block: Blockly.Block,
  input: string,
): Array<{ statement: Statement; node: StatementNode }> {
  return stack(block, input).flatMap((entry) => {
    if (entry.type === "editor_comment") {
      return [];
    }
    if (entry.type === "editor_region") {
      return readStatements(entry, "ACTIONS");
    }
    return [readStatement(entry)];
  });
}

function readOptionChoice(block: Blockly.Block): CommandOptionChoice {
  if (block.type !== "command_option_choice") {
    throw new GenerateError(
      say(
        "Only choice blocks can go in the choices slot.",
        "Seuls des blocs de choix peuvent aller dans l'emplacement des choix.",
      ),
      block.id,
    );
  }
  return {
    name: text(block, "NAME"),
    value: text(block, "VALUE"),
    ...readTranslations(block, ["name"]),
  };
}

function readOption(block: Blockly.Block): CommandOption | null {
  if (block.type !== "command_option") {
    return null;
  }
  const kind = oneOf(block, "KIND", OPTION_KINDS);
  // The block hides the limits of the other kinds, but keeps what they hold.
  const limit = (field: OptionLimit) =>
    optionTakes(kind, field) ? optionalText(block, field) : undefined;
  const minValue = limit("MIN_VALUE");
  const maxValue = limit("MAX_VALUE");
  const minLength = limit("MIN_LENGTH");
  const maxLength = limit("MAX_LENGTH");
  const choices = stack(block, "CHOICES").map(readOptionChoice);
  const autocomplete = splitChoices(limit("AUTOCOMPLETE") ?? "");
  const channelTypes = optionTakes(kind, "CHANNEL_TYPES")
    ? readChannelTypes(block, "CHANNEL_TYPES")
    : [];
  const fileTypes = splitChoices(limit("FILE_TYPES") ?? "");
  return {
    name: text(block, "NAME"),
    description: text(block, "DESCRIPTION"),
    kind,
    required: checked(block, "REQUIRED"),
    ...(choices.length > 0 ? { choices } : {}),
    ...(autocomplete.length > 0 ? { autocomplete } : {}),
    ...(minValue ? { min_value: minValue } : {}),
    ...(maxValue ? { max_value: maxValue } : {}),
    ...(minLength ? { min_length: minLength } : {}),
    ...(maxLength ? { max_length: maxLength } : {}),
    ...(channelTypes.length > 0 ? { channel_types: channelTypes } : {}),
    ...(fileTypes.length > 0 ? { file_types: fileTypes } : {}),
    ...readTranslations(block, ["name", "description"]),
  };
}

function readOptions(block: Blockly.Block): {
  options: CommandOption[];
  optionBlockIds: string[];
} {
  const options: CommandOption[] = [];
  const optionBlockIds: string[] = [];
  for (const optBlock of stack(block, "OPTIONS")) {
    const option = readOption(optBlock);
    if (option !== null) {
      options.push(option);
      optionBlockIds.push(optBlock.id);
    }
  }
  return { options, optionBlockIds };
}

function readCommandPermission(block: Blockly.Block): CommandPermission {
  const raw = String(block.getFieldValue("PERMISSION") ?? "EVERYONE").toLowerCase();
  switch (raw) {
    case "manage_messages":
    case "kick_members":
    case "ban_members":
    case "moderate_members":
    case "manage_channels":
    case "manage_roles":
    case "manage_guild":
    case "administrator":
      return raw;
    default:
      return "everyone";
  }
}

/** Where a command is available, as its block's dropdowns and checkbox set it. */
function readCommandPlacement(
  block: Blockly.Block,
): Pick<Extract<Trigger, { type: "slash_command" }>, "contexts" | "integration_types" | "nsfw"> {
  const contexts = String(block.getFieldValue("CONTEXTS") ?? "guild")
    .split("_")
    .reduce<NonNullable<Extract<Trigger, { type: "slash_command" }>["contexts"]>>(
      (values, part, index, parts) => {
        if (part === "guild") values.push("guild");
        if (part === "bot" && parts[index + 1] === "dm") values.push("bot_dm");
        if (part === "private" && parts[index + 1] === "channel") values.push("private_channel");
        return values;
      },
      [],
    );
  const integration_types = String(block.getFieldValue("INSTALLATION") ?? "guild_install")
    .split("_")
    .reduce<NonNullable<Extract<Trigger, { type: "slash_command" }>["integration_types"]>>(
      (values, part, index, parts) => {
        if (part === "guild" && parts[index + 1] === "install") values.push("guild_install");
        if (part === "user" && parts[index + 1] === "install") values.push("user_install");
        return values;
      },
      [],
    );
  const nsfw = String(block.getFieldValue("NSFW") ?? "FALSE") === "TRUE";
  return {
    ...(contexts.length === 1 && contexts[0] === "guild" ? {} : { contexts }),
    ...(integration_types.length === 1 && integration_types[0] === "guild_install"
      ? {}
      : { integration_types }),
    ...(nsfw ? { nsfw: true } : {}),
  };
}

/** The translations of a block's texts, under the names a program gives them. */
function readTranslations(
  block: Blockly.Block,
  parts: readonly TextPart[],
): Partial<Record<`${TextPart}_localizations`, Localizations>> {
  return Object.fromEntries(
    parts.flatMap((part) => {
      const localizations = blockTranslations(block, part);
      return Object.keys(localizations).length > 0
        ? [[`${part}_localizations`, localizations]]
        : [];
    }),
  );
}

function readTriggerWithMap(
  block: Blockly.Block,
): { trigger: Trigger; optionBlockIds: string[] } | null {
  switch (block.type) {
    case "slash_command": {
      const { options, optionBlockIds } = readOptions(block);
      const default_permission = readCommandPermission(block);
      return {
        trigger: {
          type: "slash_command",
          name: text(block, "NAME"),
          description: text(block, "DESCRIPTION"),
          options,
          ...(default_permission !== "everyone" ? { default_permission } : {}),
          ...readCommandPlacement(block),
          ...readTranslations(block, ["name", "description"]),
        },
        optionBlockIds,
      };
    }
    case "slash_subcommand": {
      const { options, optionBlockIds } = readOptions(block);
      const group = optionalText(block, "GROUP");
      return {
        trigger: {
          type: "slash_subcommand",
          command: text(block, "COMMAND"),
          ...(group !== undefined ? { group } : {}),
          subcommand: text(block, "SUBCOMMAND"),
          description: text(block, "DESCRIPTION"),
          options,
          ...readCommandPlacement(block),
          ...readTranslations(block, [
            "command",
            ...(group !== undefined ? (["group"] as const) : []),
            "name",
            "description",
          ]),
        },
        optionBlockIds,
      };
    }
    case "user_command": {
      const default_permission = readCommandPermission(block);
      return {
        trigger: {
          type: "user_command",
          name: text(block, "NAME").trim(),
          ...(default_permission !== "everyone" ? { default_permission } : {}),
          ...readCommandPlacement(block),
          ...readTranslations(block, ["name"]),
        },
        optionBlockIds: [],
      };
    }
    case "message_command": {
      const default_permission = readCommandPermission(block);
      return {
        trigger: {
          type: "message_command",
          name: text(block, "NAME").trim(),
          ...(default_permission !== "everyone" ? { default_permission } : {}),
          ...readCommandPlacement(block),
          ...readTranslations(block, ["name"]),
        },
        optionBlockIds: [],
      };
    }
    case "modal_submit":
      return {
        trigger: { type: "modal_submit", id: text(block, "ID").trim() },
        optionBlockIds: [],
      };
    case "member_join":
    case "member_leave":
    case "member_update":
    case "member_ban":
    case "member_unban":
    case "message_create":
    case "message_edit":
    case "message_delete":
    case "thread_create":
    case "channel_create":
    case "channel_update":
    case "channel_delete":
    case "role_create":
    case "role_update":
    case "role_delete":
    case "invite_create":
    case "invite_delete":
    case "poll_vote_add":
    case "poll_vote_remove":
    case "voice_state_update":
    case "audit_log_entry_create":
    case "webhooks_update":
      return { trigger: { type: block.type }, optionBlockIds: [] };
    case "guild_scheduled_event":
      return {
        trigger: {
          type: "guild_scheduled_event",
          kind: oneOf(block, "KIND", SCHEDULED_EVENT_KINDS),
        },
        optionBlockIds: [],
      };
    case "stage_instance_event":
      return {
        trigger: {
          type: "stage_instance_event",
          kind: oneOf(block, "KIND", STAGE_EVENT_KINDS),
        },
        optionBlockIds: [],
      };
    case "guild_expressions_update":
      return {
        trigger: {
          type: "guild_expressions_update",
          kind: oneOf(block, "KIND", EXPRESSION_EVENT_KINDS),
        },
        optionBlockIds: [],
      };
    case "message_contains":
      return {
        trigger: {
          type: "message_contains",
          pattern: text(block, "PATTERN"),
          case_sensitive: checked(block, "CASE_SENSITIVE"),
        },
        optionBlockIds: [],
      };
    case "reaction_add":
    case "reaction_remove": {
      const emoji = optionalText(block, "EMOJI");
      const message_id = optionalText(block, "MESSAGE_ID");
      return {
        trigger: {
          type: block.type,
          ...(emoji !== undefined ? { emoji } : {}),
          ...(message_id !== undefined ? { message_id } : {}),
        },
        optionBlockIds: [],
      };
    }
    case "voice_join":
    case "voice_leave":
    case "voice_move": {
      const channel_id = optionalText(block, "CHANNEL_ID");
      return {
        trigger: { type: block.type, ...(channel_id !== undefined ? { channel_id } : {}) },
        optionBlockIds: [],
      };
    }
    case "automod_execution": {
      const rule_id = optionalText(block, "RULE_ID");
      return {
        trigger: {
          type: "automod_execution",
          ...(rule_id !== undefined ? { rule_id } : {}),
        },
        optionBlockIds: [],
      };
    }
    case "button_click":
      return {
        trigger: {
          type: "button_click",
          id: text(block, "ID").trim(),
        },
        optionBlockIds: [],
      };
    case "select_menu_trigger":
      return {
        trigger: {
          type: "select_menu",
          id: text(block, "ID").trim(),
        },
        optionBlockIds: [],
      };
    case "schedule":
      return {
        trigger: {
          type: "schedule",
          interval: Math.trunc(num(block, "INTERVAL")),
          unit: oneOf(block, "UNIT", SCHEDULE_UNITS),
        },
        optionBlockIds: [],
      };
    case "at_time":
      return {
        trigger: { type: "at_time", timestamp: Math.trunc(num(block, "TIMESTAMP")) },
        optionBlockIds: [],
      };
    case "calendar":
      return {
        trigger: {
          type: "calendar",
          hour: Math.trunc(num(block, "HOUR")),
          minute: Math.trunc(num(block, "MINUTE")),
          timezone: text(block, "TIMEZONE").trim(),
          repeat: calendarRepeat(block),
        },
        optionBlockIds: [],
      };
    case "rss_item":
      return {
        trigger: {
          type: "rss_item",
          url: text(block, "URL").trim(),
          websub: checked(block, "WEBSUB"),
        },
        optionBlockIds: [],
      };
    case "custom_event":
      return {
        trigger: { type: "custom_event", name: text(block, "NAME").trim() },
        optionBlockIds: [],
      };
    case "autocomplete": {
      const group = text(block, "GROUP").trim();
      const subcommand = text(block, "SUBCOMMAND").trim();
      return {
        trigger: {
          type: "autocomplete",
          command: text(block, "COMMAND").trim(),
          ...(group ? { group } : {}),
          ...(subcommand ? { subcommand } : {}),
          option: text(block, "OPTION").trim(),
        },
        optionBlockIds: [],
      };
    }
    case "on_error":
      return { trigger: { type: "on_error" }, optionBlockIds: [] };
    case "webhook_received": {
      const signatureAlgorithm = oneOf(block, "SIGNATURE_ALGORITHM", WEBHOOK_SIGNATURE_ALGORITHMS);
      const signatureHeader = text(block, "SIGNATURE_HEADER").trim();
      const timestampHeader = text(block, "TIMESTAMP_HEADER").trim();
      return {
        trigger: {
          type: "webhook_received",
          name: text(block, "NAME").trim(),
          signature_algorithm: signatureAlgorithm,
          ...(signatureHeader ? { signature_header: signatureHeader } : {}),
          ...(timestampHeader ? { timestamp_header: timestampHeader } : {}),
        },
        optionBlockIds: [],
      };
    }
    default:
      return null;
  }
}

/** The value plugged into `input`, which must not be empty. */
function value(block: Blockly.Block, input: string): ReadExpr {
  const target = block.getInputTargetBlock(input);
  if (!target || !target.isEnabled()) {
    throw new GenerateError(
      say(
        "This block has an empty slot: drop a value in it.",
        "Ce bloc a un emplacement vide : déposez-y une valeur.",
      ),
      block.id,
    );
  }
  const typed = typedSlotNumber(target);
  return typed === null
    ? readExpr(target)
    : { expr: numberExpr(typed), node: { blockId: target.id, children: [] } };
}

interface ReadExpr {
  expr: Expr;
  node: ExprNode;
}

/** Whole numbers stay whole; the others are exact decimals, written without an exponent. */
export function numberExpr(number: number): Expr {
  if (Number.isSafeInteger(number)) {
    return { type: "number", value: number };
  }
  if (Number.isInteger(number)) {
    return { type: "decimal", value: BigInt(number).toString() };
  }
  const written = String(number);
  return { type: "decimal", value: written.includes("e") ? number.toFixed(20) : written };
}

/** The values of a block's numbered slots, in order. */
function slotValues(block: Blockly.Block, slot: string): ReadExpr[] {
  const values: ReadExpr[] = [];
  while (block.getInput(`${slot}${values.length}`)) {
    values.push(value(block, `${slot}${values.length}`));
  }
  return values;
}

/** Joins parts two by two, so that many of them nest as little as possible. */
export function balanced<T>(parts: readonly T[], empty: T, join: (left: T, right: T) => T): T {
  if (parts.length < 2) {
    return parts[0] ?? empty;
  }
  const middle = Math.ceil(parts.length / 2);
  return join(
    balanced(parts.slice(0, middle), empty, join),
    balanced(parts.slice(middle), empty, join),
  );
}

function optionalValue(
  block: Blockly.Block,
  input: string,
): { expr: Expr; node?: ExprNode } | null {
  const target = block.getInputTargetBlock(input);
  return target && target.isEnabled() ? readExpr(target) : null;
}

function subflowParameters(block: Blockly.Block): string[] {
  return text(block, "PARAMETERS")
    .split(",")
    .map((parameter) => parameter.trim())
    .filter(Boolean);
}

function readExpr(block: Blockly.Block): { expr: Expr; node: ExprNode } {
  const leaf = (expr: Expr): { expr: Expr; node: ExprNode } => ({
    expr,
    node: { blockId: block.id, children: [] },
  });
  switch (block.type) {
    case "value_text":
      return leaf({ type: "text", value: text(block, "TEXT") });
    case "value_null":
      return leaf({ type: "null" });
    case "value_empty_list":
      return leaf({ type: "empty_list" });
    case "value_empty_object":
      return leaf({ type: "empty_object" });
    case "value_list_of": {
      const empty: ReadExpr = {
        expr: { type: "empty_list" },
        node: { blockId: block.id, children: [] },
      };
      const items = slotValues(block, "ITEM").map((item): ReadExpr => ({
        expr: { type: "list_append_native", list: empty.expr, item: item.expr },
        node: { blockId: block.id, children: [empty.node, item.node] },
      }));
      return balanced(items, empty, (left, right) => ({
        expr: { type: "list_concat", left: left.expr, right: right.expr },
        node: { blockId: block.id, children: [left.node, right.node] },
      }));
    }
    case "value_object_of": {
      const entries = slotValues(block, "VALUE").map((entry, index): ReadExpr => ({
        expr: {
          type: "object_create",
          key: { type: "text", value: text(block, `KEY${index}`) },
          value: entry.expr,
        },
        node: {
          blockId: block.id,
          children: [{ blockId: block.id, children: [] }, entry.node],
        },
      }));
      return balanced(
        entries,
        { expr: { type: "empty_object" }, node: { blockId: block.id, children: [] } },
        (left, right) => ({
          expr: { type: "object_merge", left: left.expr, right: right.expr },
          node: { blockId: block.id, children: [left.node, right.node] },
        }),
      );
    }
    case "value_number":
      return leaf(numberExpr(num(block, "NUM")));
    case "value_decimal":
      return leaf({ type: "decimal", value: text(block, "VALUE").trim() });
    case "logic_boolean":
      return leaf({ type: "boolean", value: text(block, "VALUE") === "true" });
    case "variable_get":
      return leaf({
        type: "variable",
        scope: oneOf(block, "SCOPE", SCOPES),
        name: text(block, "NAME"),
      });
    case "variable_default": {
      const fallback = value(block, "FALLBACK");
      return {
        expr: {
          type: "variable_default",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          fallback: fallback.expr,
        },
        node: { blockId: block.id, children: [fallback.node] },
      };
    }
    case "variable_keys":
      return leaf({
        type: "variable_keys",
        scope: oneOf(block, "SCOPE", SCOPES),
        prefix: text(block, "PREFIX").trim(),
      });
    case "stored_variable": {
      const name = value(block, "NAME");
      return {
        expr: {
          type: "stored_variable",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: name.expr,
        },
        node: { blockId: block.id, children: [name.node] },
      };
    }
    case "score_get": {
      const participant = value(block, "PARTICIPANT");
      return {
        expr: {
          type: "score",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          participant: participant.expr,
        },
        node: { blockId: block.id, children: [participant.node] },
      };
    }
    case "warning_count":
      return leaf({ type: "warning_count", member_id: text(block, "MEMBER_ID").trim() });
    case "warning_list":
      return leaf({
        type: "warnings",
        member_id: text(block, "MEMBER_ID").trim(),
        format: oneOf(block, "FORMAT", WARNING_FORMATS),
      });
    case "scoreboard":
      return leaf({
        type: "scoreboard",
        scope: oneOf(block, "SCOPE", SCOPES),
        name: text(block, "NAME"),
        limit: Math.trunc(num(block, "LIMIT")),
      });
    case "value_option":
      return leaf({ type: "option", name: text(block, "NAME") });
    case "value_selected":
      return leaf({ type: "selected" });
    case "value_modal_field":
      return leaf({ type: "modal_field", id: text(block, "ID").trim() });
    case "value_member_roles":
      return leaf({ type: "member_roles" });
    case "value_message_attachment_urls":
      return leaf({ type: "message_attachment_urls" });
    case "value_message_embeds":
      return leaf({ type: "message_embeds" });
    case "value_current_context":
      return leaf({ type: "text", value: CONTEXT_FIELDS[text(block, "FIELD")] ?? "" });
    case "logic_current_user_is_bot":
      return leaf({
        type: "compare",
        op: "equal",
        left: { type: "text", value: "{user.is_bot}" },
        right: { type: "text", value: "true" },
      });
    case "logic_current_channel_is_nsfw":
      return leaf({
        type: "compare",
        op: "equal",
        left: { type: "text", value: "{channel.nsfw}" },
        right: { type: "text", value: "true" },
      });
    case "value_target":
      return leaf({ type: "target", field: oneOf(block, "FIELD", TARGET_FIELDS) });
    case "value_custom_event_payload": {
      const path = value(block, "PATH");
      return {
        expr: { type: "custom_event_payload", path: path.expr },
        node: { blockId: block.id, children: [path.node] },
      };
    }
    case "value_created_task_id":
      return leaf({ type: "created_task_id" });
    case "value_webhook_payload": {
      const path = optionalValue(block, "PATH");
      const expr = path ? path.expr : ({ type: "text", value: "" } as const);
      const child = path?.node ?? { blockId: block.id, children: [] };
      return {
        expr: { type: "webhook_payload", path: expr },
        node: { blockId: block.id, children: [child] },
      };
    }
    case "value_webhook_header": {
      const name = value(block, "NAME");
      return {
        expr: { type: "webhook_header", name: name.expr },
        node: { blockId: block.id, children: [name.node] },
      };
    }
    case "value_discord_mention": {
      const id = value(block, "ID");
      return {
        expr: { type: "mention", kind: oneOf(block, "KIND", MENTION_KINDS), id: id.expr },
        node: { blockId: block.id, children: [id.node] },
      };
    }
    case "value_message_link": {
      const guildId = value(block, "GUILD_ID");
      const channelId = value(block, "CHANNEL_ID");
      const messageId = value(block, "MESSAGE_ID");
      return {
        expr: {
          type: "message_link",
          guild_id: guildId.expr,
          channel_id: channelId.expr,
          message_id: messageId.expr,
        },
        node: { blockId: block.id, children: [guildId.node, channelId.node, messageId.node] },
      };
    }
    case "value_random": {
      const min = value(block, "MIN");
      const max = value(block, "MAX");
      return {
        expr: { type: "random", min: min.expr, max: max.expr },
        node: { blockId: block.id, children: [min.node, max.node] },
      };
    }
    case "value_generate_uuid":
      return leaf({ type: "generate_uuid" });
    case "value_math": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: {
          type: "math",
          op: oneOf(block, "OP", MATH_OPS),
          left: left.expr,
          right: right.expr,
        },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "value_number_unary": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "number_unary", op: oneOf(block, "OP", NUMBER_UNARY_OPS), value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_number_binary": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: {
          type: "number_binary",
          op: oneOf(block, "OP", NUMBER_BINARY_OPS),
          left: left.expr,
          right: right.expr,
        },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "value_clamp": {
      const inner = value(block, "VALUE");
      const min = value(block, "MIN");
      const max = value(block, "MAX");
      return {
        expr: { type: "clamp", value: inner.expr, min: min.expr, max: max.expr },
        node: { blockId: block.id, children: [inner.node, min.node, max.node] },
      };
    }
    case "value_map_range": {
      const entries = ["VALUE", "FROM_MIN", "FROM_MAX", "TO_MIN", "TO_MAX"].map((input) =>
        value(block, input),
      );
      return {
        expr: {
          type: "map_range",
          value: entries[0]!.expr,
          from_min: entries[1]!.expr,
          from_max: entries[2]!.expr,
          to_min: entries[3]!.expr,
          to_max: entries[4]!.expr,
        },
        node: { blockId: block.id, children: entries.map((entry) => entry.node) },
      };
    }
    case "value_random_decimal": {
      const min = value(block, "MIN");
      const max = value(block, "MAX");
      return {
        expr: { type: "random_decimal", min: min.expr, max: max.expr },
        node: { blockId: block.id, children: [min.node, max.node] },
      };
    }
    case "logic_number_test": {
      const inner = value(block, "VALUE");
      const test = text(block, "TEST");
      const expr =
        test === "even"
          ? { type: "is_even" as const, value: inner.expr }
          : test === "odd"
            ? { type: "is_odd" as const, value: inner.expr }
            : { type: "is_number" as const, value: inner.expr };
      return { expr, node: { blockId: block.id, children: [inner.node] } };
    }
    case "logic_between": {
      const inner = value(block, "VALUE");
      const min = value(block, "MIN");
      const max = value(block, "MAX");
      return {
        expr: {
          type: "between",
          value: inner.expr,
          min: min.expr,
          max: max.expr,
          inclusive: checked(block, "INCLUSIVE"),
        },
        node: { blockId: block.id, children: [inner.node, min.node, max.node] },
      };
    }
    case "logic_is_discord_id": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "is_discord_id", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "logic_is_email": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "is_email", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "logic_is_url": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "is_url", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "logic_compare": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: {
          type: "compare",
          op: oneOf(block, "OP", COMPARE_OPS),
          left: left.expr,
          right: right.expr,
        },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "logic_regex_matches": {
      const textValue = value(block, "TEXT");
      const pattern = value(block, "PATTERN");
      return {
        expr: { type: "regex_matches", text: textValue.expr, pattern: pattern.expr },
        node: { blockId: block.id, children: [textValue.node, pattern.node] },
      };
    }
    case "logic_regex_is_valid": {
      const pattern = value(block, "PATTERN");
      return {
        expr: { type: "regex_is_valid", pattern: pattern.expr },
        node: { blockId: block.id, children: [pattern.node] },
      };
    }
    case "value_regex_find_first": {
      const textValue = value(block, "TEXT");
      const pattern = value(block, "PATTERN");
      return {
        expr: { type: "regex_find_first", text: textValue.expr, pattern: pattern.expr },
        node: { blockId: block.id, children: [textValue.node, pattern.node] },
      };
    }
    case "value_regex_find_all": {
      const textValue = value(block, "TEXT");
      const pattern = value(block, "PATTERN");
      return {
        expr: { type: "regex_find_all", text: textValue.expr, pattern: pattern.expr },
        node: { blockId: block.id, children: [textValue.node, pattern.node] },
      };
    }
    case "value_regex_replace": {
      const textValue = value(block, "TEXT");
      const pattern = value(block, "PATTERN");
      const replacement = value(block, "REPLACEMENT");
      return {
        expr: {
          type: "regex_replace",
          text: textValue.expr,
          pattern: pattern.expr,
          replacement: replacement.expr,
        },
        node: { blockId: block.id, children: [textValue.node, pattern.node, replacement.node] },
      };
    }
    case "value_regex_named_group": {
      const textValue = value(block, "TEXT");
      const pattern = value(block, "PATTERN");
      const group = value(block, "GROUP");
      return {
        expr: {
          type: "regex_named_group",
          text: textValue.expr,
          pattern: pattern.expr,
          group: group.expr,
        },
        node: { blockId: block.id, children: [textValue.node, pattern.node, group.node] },
      };
    }
    case "logic_operation": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: {
          type: text(block, "OP") === "or" ? "or" : "and",
          left: left.expr,
          right: right.expr,
        },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "logic_not": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "not", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "logic_xor": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: { type: "xor", left: left.expr, right: right.expr },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "has_role":
      return leaf({ type: "has_role", role_id: text(block, "ROLE_ID").trim() });
    case "logic_has_any_role": {
      const roles = value(block, "ROLES");
      return {
        expr: { type: "has_any_role", roles: roles.expr },
        node: { blockId: block.id, children: [roles.node] },
      };
    }
    case "logic_has_all_roles": {
      const roles = value(block, "ROLES");
      return {
        expr: { type: "has_all_roles", roles: roles.expr },
        node: { blockId: block.id, children: [roles.node] },
      };
    }
    case "has_permission":
      return leaf({ type: "has_permission", permission: readCommandPermission(block) });
    case "logic_member_is_timed_out":
      return leaf({ type: "member_is_timed_out" });
    case "value_user_account_age":
      return leaf({ type: "user_account_age" });
    case "value_member_join_age":
      return leaf({ type: "member_join_age" });
    case "value_text_op": {
      const inner = value(block, "VALUE");
      return {
        expr: {
          type: "text_op",
          op: oneOf(block, "OP", TEXT_TRANSFORM_OPS),
          value: inner.expr,
        },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_html_to_markdown":
    case "value_markdown_to_html":
    case "value_strip_html":
    case "value_decode_html":
    case "value_escape_html":
    case "value_slug":
    case "value_remove_accents": {
      const inner = value(block, "VALUE");
      return {
        expr: {
          type: "text_op",
          op: TEXT_OP_BLOCKS.get(block.type) ?? "html_to_markdown",
          value: inner.expr,
        },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_text_case": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "text_op", op: oneOf(block, "OP", TEXT_CASES), value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_text_hash": {
      const inner = value(block, "VALUE");
      const algorithm = oneOf(block, "ALGORITHM", HASH_ALGORITHMS);
      return {
        expr: { type: "text_hash", algorithm, value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_text_hmac": {
      const inner = value(block, "VALUE");
      const key = value(block, "KEY");
      return {
        expr: {
          type: "text_hmac",
          algorithm: oneOf(block, "ALGORITHM", HMAC_ALGORITHMS),
          encoding: oneOf(block, "ENCODING", SIGNATURE_ENCODINGS),
          value: inner.expr,
          key: key.expr,
        },
        node: { blockId: block.id, children: [inner.node, key.node] },
      };
    }
    case "value_text_between": {
      const source = value(block, "TEXT");
      const start = value(block, "START");
      const end = value(block, "END");
      return {
        expr: { type: "text_between", text: source.expr, start: start.expr, end: end.expr },
        node: { blockId: block.id, children: [source.node, start.node, end.node] },
      };
    }
    case "value_url_part": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "url_part", part: oneOf(block, "PART", URL_PARTS), value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_url_parameter": {
      const inner = value(block, "VALUE");
      const name = value(block, "NAME");
      return {
        expr: { type: "url_parameter", value: inner.expr, name: name.expr },
        node: { blockId: block.id, children: [inner.node, name.node] },
      };
    }
    case "value_text_encode":
    case "value_text_decode": {
      const inner = value(block, "VALUE");
      const base = oneOf(block, "BASE", TEXT_BASES);
      return {
        expr:
          block.type === "value_text_encode"
            ? { type: "text_encode", base, value: inner.expr }
            : { type: "text_decode", base, value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_number_base": {
      const source = value(block, "VALUE");
      const from = value(block, "FROM");
      const to = value(block, "TO");
      return {
        expr: { type: "number_base", value: source.expr, from: from.expr, to: to.expr },
        node: { blockId: block.id, children: [source.node, from.node, to.node] },
      };
    }
    case "value_text_replace_many": {
      const source = value(block, "TEXT");
      const to = slotValues(block, "TO");
      const pairs = slotValues(block, "FROM").map((from, index) => ({ from, to: to[index] }));
      return {
        expr: {
          type: "text_replace_many",
          text: source.expr,
          replacements: pairs.map((pair) => ({ from: pair.from.expr, to: pair.to.expr })),
        },
        node: {
          blockId: block.id,
          children: [source.node, ...pairs.flatMap((pair) => [pair.from.node, pair.to.node])],
        },
      };
    }
    case "value_text_replace": {
      const source = value(block, "TEXT");
      const from = value(block, "FROM");
      const to = value(block, "TO");
      return {
        expr: {
          type: "text_replace",
          text: source.expr,
          from: from.expr,
          to: to.expr,
        },
        node: { blockId: block.id, children: [source.node, from.node, to.node] },
      };
    }
    case "value_text_replace_first": {
      const textValue = value(block, "TEXT");
      const from = value(block, "FROM");
      const to = value(block, "TO");
      return {
        expr: { type: "text_replace_first", text: textValue.expr, from: from.expr, to: to.expr },
        node: { blockId: block.id, children: [textValue.node, from.node, to.node] },
      };
    }
    case "value_text_substring": {
      const textValue = value(block, "TEXT");
      const start = value(block, "START");
      const length = value(block, "LENGTH");
      return {
        expr: {
          type: "text_substring",
          text: textValue.expr,
          start: start.expr,
          length: length.expr,
        },
        node: { blockId: block.id, children: [textValue.node, start.node, length.node] },
      };
    }
    case "value_text_char_at": {
      const textValue = value(block, "TEXT");
      const index = value(block, "INDEX");
      return {
        expr: { type: "text_char_at", text: textValue.expr, index: index.expr },
        node: { blockId: block.id, children: [textValue.node, index.node] },
      };
    }
    case "value_text_index_of": {
      const textValue = value(block, "TEXT");
      const search = value(block, "SEARCH");
      return {
        expr: { type: "text_index_of", text: textValue.expr, search: search.expr },
        node: { blockId: block.id, children: [textValue.node, search.node] },
      };
    }
    case "value_text_truncate": {
      const textValue = value(block, "TEXT");
      const length = value(block, "LENGTH");
      return {
        expr: {
          type: "text_truncate",
          text: textValue.expr,
          length: length.expr,
          ...(optionalText(block, "SUFFIX") ? { suffix: text(block, "SUFFIX") } : {}),
        },
        node: { blockId: block.id, children: [textValue.node, length.node] },
      };
    }
    case "value_text_pad": {
      const textValue = value(block, "TEXT");
      const length = value(block, "LENGTH");
      const fill = value(block, "FILL");
      return {
        expr: {
          type: "text_pad",
          text: textValue.expr,
          length: length.expr,
          fill: fill.expr,
          end: text(block, "SIDE") === "end",
        },
        node: { blockId: block.id, children: [textValue.node, length.node, fill.node] },
      };
    }
    case "value_text_repeat": {
      const textValue = value(block, "TEXT");
      const count = value(block, "COUNT");
      return {
        expr: { type: "text_repeat", text: textValue.expr, count: count.expr },
        node: { blockId: block.id, children: [textValue.node, count.node] },
      };
    }
    case "value_parse_number": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "parse_number", value: inner.expr, integer: checked(block, "INTEGER") },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_format_number": {
      const source = value(block, "VALUE");
      const decimals = value(block, "DECIMALS");
      return {
        expr: { type: "format_number", value: source.expr, decimals: decimals.expr },
        node: { blockId: block.id, children: [source.node, decimals.node] },
      };
    }
    case "value_parse_boolean": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "parse_boolean", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_list_split": {
      const textValue = value(block, "TEXT");
      return {
        expr: { type: "split_text", text: textValue.expr, separator: text(block, "SEPARATOR") },
        node: { blockId: block.id, children: [textValue.node] },
      };
    }
    case "value_list_join": {
      const list = value(block, "LIST");
      return {
        expr: { type: "join_list", list: list.expr, separator: text(block, "SEPARATOR") },
        node: { blockId: block.id, children: [list.node] },
      };
    }
    case "value_csv_parse": {
      const source = value(block, "VALUE");
      return {
        expr: { type: "csv_parse", value: source.expr },
        node: { blockId: block.id, children: [source.node] },
      };
    }
    case "value_csv_stringify": {
      const list = value(block, "LIST");
      return {
        expr: { type: "csv_stringify", list: list.expr },
        node: { blockId: block.id, children: [list.node] },
      };
    }
    case "value_list_first":
    case "value_list_last":
    case "value_list_reverse":
    case "value_list_sort":
    case "value_list_shuffle":
    case "value_list_unique":
    case "value_list_filter_empty":
    case "value_list_length_native": {
      const list = value(block, "LIST");
      const type = block.type.replace("value_", "") as
        | "list_first"
        | "list_last"
        | "list_reverse"
        | "list_sort"
        | "list_shuffle"
        | "list_unique"
        | "list_filter_empty"
        | "list_length_native";
      return {
        expr: { type, list: list.expr },
        node: { blockId: block.id, children: [list.node] },
      };
    }
    case "value_list_slice": {
      const list = value(block, "LIST");
      const start = value(block, "START");
      const length = value(block, "LENGTH");
      return {
        expr: { type: "list_slice", list: list.expr, start: start.expr, length: length.expr },
        node: { blockId: block.id, children: [list.node, start.node, length.node] },
      };
    }
    case "logic_list_contains_value":
    case "value_list_index_of": {
      const list = value(block, "LIST");
      const item = value(block, "ITEM");
      const type =
        block.type === "logic_list_contains_value" ? "list_contains_value" : "list_index_of";
      return {
        expr: { type, list: list.expr, item: item.expr },
        node: { blockId: block.id, children: [list.node, item.node] },
      };
    }
    case "logic_object_has_key": {
      const object = value(block, "OBJECT");
      const key = value(block, "KEY");
      return {
        expr: { type: "object_has_key", object: object.expr, key: key.expr },
        node: { blockId: block.id, children: [object.node, key.node] },
      };
    }
    case "value_list_set": {
      const list = value(block, "LIST");
      const index = value(block, "INDEX");
      const item = value(block, "ITEM");
      return {
        expr: { type: "list_set", list: list.expr, index: index.expr, item: item.expr },
        node: { blockId: block.id, children: [list.node, index.node, item.node] },
      };
    }
    case "value_list_append_native": {
      const list = value(block, "LIST");
      const item = value(block, "ITEM");
      return {
        expr: { type: "list_append_native", list: list.expr, item: item.expr },
        node: { blockId: block.id, children: [list.node, item.node] },
      };
    }
    case "value_list_count_value": {
      const list = value(block, "LIST");
      const item = value(block, "ITEM");
      return {
        expr: { type: "list_count_value", list: list.expr, item: item.expr },
        node: { blockId: block.id, children: [list.node, item.node] },
      };
    }
    case "value_list_concat": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: { type: "list_concat", left: left.expr, right: right.expr },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "value_list_remove_value": {
      const list = value(block, "LIST");
      const item = value(block, "ITEM");
      return {
        expr: { type: "list_remove_value", list: list.expr, item: item.expr },
        node: { blockId: block.id, children: [list.node, item.node] },
      };
    }
    case "value_list_remove_at": {
      const list = value(block, "LIST");
      const index = value(block, "INDEX");
      return {
        expr: { type: "list_remove_at", list: list.expr, index: index.expr },
        node: { blockId: block.id, children: [list.node, index.node] },
      };
    }
    case "value_rss_field":
      return leaf({
        type: "rss_field",
        path: oneOf(block, "PATH", [
          "title",
          "link",
          "description",
          "published",
          "author",
          "id",
          "feed",
        ] as const),
      });
    case "value_xml_parse":
    case "value_xml_stringify":
    case "value_rss_parse": {
      const inner = value(block, "VALUE");
      const expr: Expr =
        block.type === "value_xml_parse"
          ? { type: "xml_parse", value: inner.expr }
          : block.type === "value_rss_parse"
            ? { type: "rss_parse", value: inner.expr }
            : { type: "xml_stringify", value: inner.expr };
      return { expr, node: { blockId: block.id, children: [inner.node] } };
    }
    case "value_json_parse": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "json_parse", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_json_stringify": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "json_stringify", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_json_path": {
      const source = value(block, "VALUE");
      const path = value(block, "PATH");
      return {
        expr: { type: "json_path", value: source.expr, path: path.expr },
        node: { blockId: block.id, children: [source.node, path.node] },
      };
    }
    case "value_object_create": {
      const key = value(block, "KEY");
      const objectValue = value(block, "VALUE");
      return {
        expr: { type: "object_create", key: key.expr, value: objectValue.expr },
        node: { blockId: block.id, children: [key.node, objectValue.node] },
      };
    }
    case "value_object_get":
    case "value_object_remove": {
      const object = value(block, "OBJECT");
      const key = value(block, "KEY");
      const type = block.type === "value_object_get" ? "object_get" : "object_remove";
      return {
        expr: { type, object: object.expr, key: key.expr },
        node: { blockId: block.id, children: [object.node, key.node] },
      };
    }
    case "value_object_set": {
      const object = value(block, "OBJECT");
      const key = value(block, "KEY");
      const objectValue = value(block, "VALUE");
      return {
        expr: { type: "object_set", object: object.expr, key: key.expr, value: objectValue.expr },
        node: { blockId: block.id, children: [object.node, key.node, objectValue.node] },
      };
    }
    case "value_object_keys": {
      const object = value(block, "OBJECT");
      return {
        expr: { type: "object_keys", object: object.expr },
        node: { blockId: block.id, children: [object.node] },
      };
    }
    case "value_object_values":
    case "value_object_entries": {
      const object = value(block, "OBJECT");
      return {
        expr: {
          type: block.type === "value_object_values" ? "object_values" : "object_entries",
          object: object.expr,
        },
        node: { blockId: block.id, children: [object.node] },
      };
    }
    case "value_object_merge": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: { type: "object_merge", left: left.expr, right: right.expr },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "value_random_choice":
      return leaf({ type: "random_choice", items: text(block, "ITEMS") });
    case "value_random_choice_weighted": {
      const items = value(block, "ITEMS");
      const weights = value(block, "WEIGHTS");
      return {
        expr: { type: "random_choice_weighted", items: items.expr, weights: weights.expr },
        node: { blockId: block.id, children: [items.node, weights.node] },
      };
    }
    case "value_discord_timestamp": {
      const offset = value(block, "OFFSET");
      return {
        expr: {
          type: "discord_timestamp",
          offset_seconds: offset.expr,
          style: oneOf(block, "STYLE", TIMESTAMP_STYLES),
        },
        node: { blockId: block.id, children: [offset.node] },
      };
    }
    case "value_date_now":
      return leaf({ type: "date_now" });
    case "value_date_parse_iso": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "date_parse_iso", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_date_from_parts": {
      const year = value(block, "YEAR");
      const month = value(block, "MONTH");
      const day = value(block, "DAY");
      const hour = value(block, "HOUR");
      const minute = value(block, "MINUTE");
      const second = value(block, "SECOND");
      return {
        expr: {
          type: "date_from_parts",
          year: year.expr,
          month: month.expr,
          day: day.expr,
          hour: hour.expr,
          minute: minute.expr,
          second: second.expr,
        },
        node: {
          blockId: block.id,
          children: [year.node, month.node, day.node, hour.node, minute.node, second.node],
        },
      };
    }
    case "value_date_from_parts_timezone": {
      const year = value(block, "YEAR");
      const month = value(block, "MONTH");
      const day = value(block, "DAY");
      const hour = value(block, "HOUR");
      const minute = value(block, "MINUTE");
      const second = value(block, "SECOND");
      const timezone = value(block, "TIMEZONE");
      return {
        expr: {
          type: "date_from_parts_timezone",
          year: year.expr,
          month: month.expr,
          day: day.expr,
          hour: hour.expr,
          minute: minute.expr,
          second: second.expr,
          timezone: timezone.expr,
        },
        node: {
          blockId: block.id,
          children: [
            year.node,
            month.node,
            day.node,
            hour.node,
            minute.node,
            second.node,
            timezone.node,
          ],
        },
      };
    }
    case "value_date_add": {
      const timestamp = value(block, "TIMESTAMP");
      const amount = value(block, "AMOUNT");
      return {
        expr: {
          type: "date_add",
          timestamp: timestamp.expr,
          amount: amount.expr,
          unit: oneOf(block, "UNIT", DATE_UNITS),
        },
        node: { blockId: block.id, children: [timestamp.node, amount.node] },
      };
    }
    case "value_date_difference": {
      const from = value(block, "FROM");
      const to = value(block, "TO");
      return {
        expr: {
          type: "date_difference",
          from: from.expr,
          to: to.expr,
          unit: oneOf(block, "UNIT", DATE_UNITS),
        },
        node: { blockId: block.id, children: [from.node, to.node] },
      };
    }
    case "value_date_part": {
      const timestamp = value(block, "TIMESTAMP");
      return {
        expr: {
          type: "date_part",
          timestamp: timestamp.expr,
          part: oneOf(block, "PART", DATE_PARTS),
        },
        node: { blockId: block.id, children: [timestamp.node] },
      };
    }
    case "value_date_part_timezone": {
      const timestamp = value(block, "TIMESTAMP");
      const timezone = value(block, "TIMEZONE");
      return {
        expr: {
          type: "date_part_timezone",
          timestamp: timestamp.expr,
          timezone: timezone.expr,
          part: oneOf(block, "PART", DATE_PARTS),
        },
        node: { blockId: block.id, children: [timestamp.node, timezone.node] },
      };
    }
    case "value_date_format": {
      const timestamp = value(block, "TIMESTAMP");
      return {
        expr: {
          type: "date_format",
          timestamp: timestamp.expr,
          format: oneOf(block, "FORMAT", DATE_FORMATS),
        },
        node: { blockId: block.id, children: [timestamp.node] },
      };
    }
    case "value_date_format_offset": {
      const timestamp = value(block, "TIMESTAMP");
      const offsetMinutes = value(block, "OFFSET");
      return {
        expr: {
          type: "date_format_offset",
          timestamp: timestamp.expr,
          offset_minutes: offsetMinutes.expr,
          format: oneOf(block, "FORMAT", DATE_FORMATS),
        },
        node: { blockId: block.id, children: [timestamp.node, offsetMinutes.node] },
      };
    }
    case "value_date_format_timezone": {
      const timestamp = value(block, "TIMESTAMP");
      const timezone = value(block, "TIMEZONE");
      return {
        expr: {
          type: "date_format_timezone",
          timestamp: timestamp.expr,
          timezone: timezone.expr,
          format: oneOf(block, "FORMAT", DATE_FORMATS),
        },
        node: { blockId: block.id, children: [timestamp.node, timezone.node] },
      };
    }
    case "value_date_boundary": {
      const timestamp = value(block, "TIMESTAMP");
      return {
        expr: {
          type: "date_boundary",
          timestamp: timestamp.expr,
          end: text(block, "BOUNDARY") === "end",
        },
        node: { blockId: block.id, children: [timestamp.node] },
      };
    }
    case "value_date_boundary_timezone": {
      const timestamp = value(block, "TIMESTAMP");
      const timezone = value(block, "TIMEZONE");
      return {
        expr: {
          type: "date_boundary_timezone",
          timestamp: timestamp.expr,
          timezone: timezone.expr,
          end: text(block, "BOUNDARY") === "end",
        },
        node: { blockId: block.id, children: [timestamp.node, timezone.node] },
      };
    }
    case "value_discord_timestamp_at": {
      const timestamp = value(block, "TIMESTAMP");
      return {
        expr: {
          type: "discord_timestamp_at",
          timestamp: timestamp.expr,
          style: oneOf(block, "STYLE", TIMESTAMP_STYLES),
        },
        node: { blockId: block.id, children: [timestamp.node] },
      };
    }
    case "logic_ternary": {
      const cond = value(block, "CONDITION");
      const whenTrue = value(block, "WHEN_TRUE");
      const whenFalse = value(block, "WHEN_FALSE");
      return {
        expr: {
          type: "ternary",
          condition: cond.expr,
          when_true: whenTrue.expr,
          when_false: whenFalse.expr,
        },
        node: { blockId: block.id, children: [cond.node, whenTrue.node, whenFalse.node] },
      };
    }
    case "logic_var_exists":
      return leaf({
        type: "var_exists",
        scope: oneOf(block, "SCOPE", SCOPES),
        name: text(block, "NAME"),
      });
    case "logic_is_empty": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "is_empty", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "logic_is_defined": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "is_defined", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "logic_same_type": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: { type: "same_type", left: left.expr, right: right.expr },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "value_concat": {
      const left = value(block, "LEFT");
      const right = value(block, "RIGHT");
      return {
        expr: { type: "text_concat", left: left.expr, right: right.expr },
        node: { blockId: block.id, children: [left.node, right.node] },
      };
    }
    case "value_coalesce": {
      const val = value(block, "VALUE");
      const fallback = value(block, "FALLBACK");
      return {
        expr: { type: "coalesce", value: val.expr, fallback: fallback.expr },
        node: { blockId: block.id, children: [val.node, fallback.node] },
      };
    }
    case "value_type_of": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "value_type", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_length_of": {
      const inner = value(block, "VALUE");
      return {
        expr: { type: "value_length", value: inner.expr },
        node: { blockId: block.id, children: [inner.node] },
      };
    }
    case "value_list_length": {
      const list = value(block, "LIST");
      return {
        expr: { type: "list_length", list: list.expr, separator: text(block, "SEPARATOR") },
        node: { blockId: block.id, children: [list.node] },
      };
    }
    case "value_list_get": {
      const list = value(block, "LIST");
      const index = value(block, "INDEX");
      return {
        expr: {
          type: "list_get",
          list: list.expr,
          separator: text(block, "SEPARATOR"),
          index: index.expr,
        },
        node: { blockId: block.id, children: [list.node, index.node] },
      };
    }
    case "logic_list_contains": {
      const list = value(block, "LIST");
      const item = value(block, "ITEM");
      return {
        expr: {
          type: "list_contains",
          list: list.expr,
          separator: text(block, "SEPARATOR"),
          item: item.expr,
          case_sensitive: checked(block, "CASE_SENSITIVE"),
        },
        node: { blockId: block.id, children: [list.node, item.node] },
      };
    }
    case "value_list_append": {
      const list = value(block, "LIST");
      const item = value(block, "ITEM");
      return {
        expr: {
          type: "list_append",
          list: list.expr,
          separator: text(block, "SEPARATOR"),
          item: item.expr,
          unique: checked(block, "UNIQUE"),
        },
        node: { blockId: block.id, children: [list.node, item.node] },
      };
    }
    case "value_list_remove": {
      const list = value(block, "LIST");
      const item = value(block, "ITEM");
      return {
        expr: {
          type: "list_remove",
          list: list.expr,
          separator: text(block, "SEPARATOR"),
          item: item.expr,
          case_sensitive: checked(block, "CASE_SENSITIVE"),
        },
        node: { blockId: block.id, children: [list.node, item.node] },
      };
    }
    default:
      throw new GenerateError(
        say("This block cannot be used as a value.", "Ce bloc ne peut pas servir de valeur."),
        block.id,
      );
  }
}

function requiredUrl(block: Blockly.Block, field: string, label: string): string {
  const url = text(block, field).trim();
  if (!url) {
    throw new GenerateError(
      say("Enter a {label} URL.", "Saisissez l'URL : {label}.", { label }),
      block.id,
    );
  }
  return url;
}

function readEmbed(block: Blockly.Block): { embed: Embed; node: EmbedNode } {
  if (block.type !== "embed") {
    throw new GenerateError(
      say(
        "Only embed blocks can go in the embeds slot.",
        "Seuls des blocs d'embed peuvent aller dans l'emplacement des embeds.",
      ),
      block.id,
    );
  }
  const title = text(block, "TITLE");
  const description = text(block, "DESCRIPTION");
  const color = text(block, "COLOR").trim();
  const fields: EmbedField[] = [];
  const fieldBlockIds: string[] = [];
  let author: EmbedAuthor | undefined;
  let authorBlockId: string | undefined;
  let footer: EmbedFooter | undefined;
  let footerBlockId: string | undefined;
  let imageUrl: string | undefined;
  let imageBlockId: string | undefined;
  let thumbnailUrl: string | undefined;
  let thumbnailBlockId: string | undefined;
  let url: string | undefined;
  let titleUrlBlockId: string | undefined;

  for (const part of stack(block, "PARTS")) {
    switch (part.type) {
      case "embed_field":
        fields.push({
          name: text(part, "NAME"),
          value: text(part, "VALUE"),
          inline: checked(part, "INLINE"),
        });
        fieldBlockIds.push(part.id);
        break;
      case "embed_author": {
        if (author) {
          throw new GenerateError(
            say("An embed can only have one author.", "Un embed ne peut avoir qu'un auteur."),
            part.id,
          );
        }
        const iconUrl = text(part, "ICON_URL").trim();
        const linkUrl = text(part, "URL").trim();
        author = {
          name: text(part, "NAME"),
          ...(linkUrl ? { url: linkUrl } : {}),
          ...(iconUrl ? { icon_url: iconUrl } : {}),
        };
        authorBlockId = part.id;
        break;
      }
      case "embed_footer": {
        if (footer) {
          throw new GenerateError(
            say("An embed can only have one footer.", "Un embed ne peut avoir qu'un pied de page."),
            part.id,
          );
        }
        const iconUrl = text(part, "ICON_URL").trim();
        footer = {
          text: text(part, "TEXT"),
          ...(iconUrl ? { icon_url: iconUrl } : {}),
        };
        footerBlockId = part.id;
        break;
      }
      case "embed_image":
        if (imageUrl !== undefined) {
          throw new GenerateError(
            say("An embed can only have one image.", "Un embed ne peut avoir qu'une grande image."),
            part.id,
          );
        }
        imageUrl = requiredUrl(part, "URL", say("large image", "grande image"));
        imageBlockId = part.id;
        break;
      case "embed_thumbnail":
        if (thumbnailUrl !== undefined) {
          throw new GenerateError(
            say(
              "An embed can only have one thumbnail.",
              "Un embed ne peut avoir qu'une petite image.",
            ),
            part.id,
          );
        }
        thumbnailUrl = requiredUrl(part, "URL", say("thumbnail", "petite image"));
        thumbnailBlockId = part.id;
        break;
      case "embed_url":
        if (url !== undefined) {
          throw new GenerateError(
            say(
              "An embed can only have one title URL.",
              "Un embed ne peut avoir qu'un lien de titre.",
            ),
            part.id,
          );
        }
        url = requiredUrl(part, "URL", say("title", "lien du titre"));
        titleUrlBlockId = part.id;
        break;
      default:
        throw new GenerateError(
          say(
            "This block cannot be placed inside an embed.",
            "Ce bloc ne peut pas être placé dans un embed.",
          ),
          part.id,
        );
    }
  }

  return {
    embed: {
      ...(title.trim() ? { title } : {}),
      ...(url !== undefined ? { url } : {}),
      ...(description.trim() ? { description } : {}),
      ...(color ? { color } : {}),
      ...(author ? { author } : {}),
      ...(footer ? { footer } : {}),
      ...(thumbnailUrl !== undefined ? { thumbnail_url: thumbnailUrl } : {}),
      ...(imageUrl !== undefined ? { image_url: imageUrl } : {}),
      fields,
      timestamp: checked(block, "TIMESTAMP"),
    },
    node: {
      blockId: block.id,
      titleUrlBlockId,
      authorBlockId,
      footerBlockId,
      thumbnailBlockId,
      imageBlockId,
      fieldBlockIds,
    },
  };
}

function readSelectOption(block: Blockly.Block): { option: SelectOption; blockId: string } {
  if (block.type !== "select_option") {
    throw new GenerateError(
      say(
        "Only option blocks can go inside a select menu.",
        "Seuls des blocs d'option peuvent aller dans un menu de choix.",
      ),
      block.id,
    );
  }
  const description = text(block, "DESCRIPTION");
  const emoji = text(block, "EMOJI").trim();
  return {
    option: {
      label: text(block, "LABEL"),
      value: text(block, "VALUE").trim(),
      ...(description.trim() ? { description } : {}),
      ...(emoji ? { emoji } : {}),
      default: checked(block, "DEFAULT"),
    },
    blockId: block.id,
  };
}

function readButton(block: Blockly.Block): ButtonSpec {
  const label = text(block, "LABEL");
  const emoji = text(block, "EMOJI").trim();
  const face = {
    ...(label.trim() ? { label } : {}),
    ...(emoji ? { emoji } : {}),
  };
  return block.type === "component_link_button"
    ? {
        type: "link",
        url: text(block, "URL").trim(),
        ...face,
        disabled: checked(block, "DISABLED"),
      }
    : {
        type: "action",
        id: text(block, "ID").trim(),
        ...face,
        style: oneOf(block, "STYLE", BUTTON_STYLES),
        disabled: checked(block, "DISABLED"),
      };
}

function readImage(block: Blockly.Block): ImageSpec {
  if (block.type !== "layout_image") {
    throw new GenerateError("Only image blocks can go inside a gallery.", block.id);
  }
  const description = text(block, "DESCRIPTION");
  return {
    url: text(block, "URL").trim(),
    ...(description.trim() ? { description } : {}),
    spoiler: checked(block, "SPOILER"),
  };
}

function readAccessory(section: Blockly.Block): { accessory: SectionAccessory; blockId: string } {
  const [block, extra] = stack(section, "ACCESSORY");
  if (!block || extra) {
    throw new GenerateError(
      "A section needs one image or one button on its right.",
      (extra ?? section).id,
    );
  }
  switch (block.type) {
    case "layout_image":
      return { accessory: { type: "image", image: readImage(block) }, blockId: block.id };
    case "component_button":
    case "component_link_button":
      return { accessory: { type: "button", button: readButton(block) }, blockId: block.id };
    default:
      throw new GenerateError("A section needs one image or one button on its right.", block.id);
  }
}

function readComponents(block: Blockly.Block): {
  components: ComponentRow[];
  nodes: ComponentRowNode[];
} {
  const rows: ComponentRow[] = [];
  const nodes: ComponentRowNode[] = [];
  let currentButtons: ButtonSpec[] = [];
  let currentButtonIds: string[] = [];

  const flushButtons = () => {
    if (currentButtons.length > 0) {
      rows.push({ type: "buttons", buttons: currentButtons });
      nodes.push({ blockId: currentButtonIds[0], buttonBlockIds: currentButtonIds });
      currentButtons = [];
      currentButtonIds = [];
    }
  };
  const pushButton = (button: ButtonSpec, blockId: string) => {
    if (currentButtons.length >= 5) {
      flushButtons();
    }
    currentButtons.push(button);
    currentButtonIds.push(blockId);
  };

  for (const item of stack(block, "COMPONENTS")) {
    switch (item.type) {
      case "component_button":
      case "component_link_button":
        pushButton(readButton(item), item.id);
        break;
      case "component_new_row":
        flushButtons();
        break;
      case "component_select_menu": {
        flushButtons();
        const placeholder = text(item, "PLACEHOLDER");
        const options = stack(item, "OPTIONS").map(readSelectOption);
        rows.push({
          type: "select_menu",
          id: text(item, "ID").trim(),
          ...(placeholder.trim() ? { placeholder } : {}),
          min_values: Math.trunc(num(item, "MIN")),
          max_values: Math.trunc(num(item, "MAX")),
          disabled: checked(item, "DISABLED"),
          options: options.map((entry) => entry.option),
        });
        nodes.push({
          blockId: item.id,
          optionBlockIds: options.map((entry) => entry.blockId),
        });
        break;
      }
      case "component_entity_select_menu": {
        flushButtons();
        const kind = oneOf(item, "KIND", ENTITY_SELECT_KINDS);
        const placeholder = text(item, "PLACEHOLDER");
        const channelTypes = kind === "channel" ? readChannelTypes(item, "CHANNEL_FILTER") : [];
        rows.push({
          type: "entity_select_menu",
          id: text(item, "ID").trim(),
          kind,
          ...(placeholder.trim() ? { placeholder } : {}),
          min_values: Math.trunc(num(item, "MIN")),
          max_values: Math.trunc(num(item, "MAX")),
          disabled: checked(item, "DISABLED"),
          ...(channelTypes.length > 0 ? { channel_types: channelTypes } : {}),
        });
        nodes.push({ blockId: item.id });
        break;
      }
      case "layout_text":
        flushButtons();
        rows.push({ type: "text", content: text(item, "CONTENT") });
        nodes.push({ blockId: item.id });
        break;
      case "layout_section": {
        flushButtons();
        const { accessory, blockId } = readAccessory(item);
        rows.push({ type: "section", content: text(item, "CONTENT"), accessory });
        nodes.push({ blockId: item.id, buttonBlockIds: [blockId] });
        break;
      }
      case "layout_gallery": {
        flushButtons();
        const images = stack(item, "IMAGES");
        rows.push({ type: "gallery", images: images.map(readImage) });
        nodes.push({ blockId: item.id, optionBlockIds: images.map((image) => image.id) });
        break;
      }
      case "layout_separator":
        flushButtons();
        rows.push({
          type: "separator",
          line: checked(item, "LINE"),
          large: text(item, "SPACE") === "large",
        });
        nodes.push({ blockId: item.id });
        break;
      case "layout_container": {
        flushButtons();
        const color = text(item, "COLOR").trim();
        const held = readComponents(item);
        rows.push({
          type: "container",
          ...(color ? { color } : {}),
          spoiler: checked(item, "SPOILER"),
          components: held.components,
        });
        nodes.push({ blockId: item.id, children: held.nodes });
        break;
      }
      default:
        throw new GenerateError(
          say(
            "This block cannot be used as a message component.",
            "Ce bloc ne peut pas servir de bouton ou de menu de message.",
          ),
          item.id,
        );
    }
  }

  flushButtons();
  return { components: rows, nodes };
}

function readPoll(block: Blockly.Block): {
  poll?: PollSpec;
  pollBlockId?: string;
  pollAnswerBlockIds?: string[];
} {
  const pollBlocks = stack(block, "POLL");
  if (pollBlocks.length === 0) {
    return {};
  }
  if (pollBlocks.length > 1) {
    throw new GenerateError(
      say("A message can only have one poll.", "Un message ne peut avoir qu'un sondage."),
      pollBlocks[1].id,
    );
  }
  const pollBlock = pollBlocks[0];
  if (pollBlock.type !== "message_poll") {
    throw new GenerateError(
      say(
        "Only a poll block can go in the poll slot.",
        "Seul un bloc de sondage peut aller dans l'emplacement du sondage.",
      ),
      pollBlock.id,
    );
  }
  const answerBlocks = stack(pollBlock, "ANSWERS");
  const answers: PollAnswerSpec[] = answerBlocks.map((ans) => {
    if (ans.type !== "poll_answer") {
      throw new GenerateError(
        say(
          "Only poll answer blocks can go inside a poll.",
          "Seuls des blocs de réponse peuvent aller dans un sondage.",
        ),
        ans.id,
      );
    }
    const emoji = optionalText(ans, "EMOJI");
    return {
      text: text(ans, "TEXT"),
      ...(emoji !== undefined ? { emoji } : {}),
    };
  });
  return {
    poll: {
      question: text(pollBlock, "QUESTION"),
      answers,
      duration_hours: Math.trunc(num(pollBlock, "DURATION")),
      allow_multiselect: checked(pollBlock, "MULTISELECT"),
    },
    pollBlockId: pollBlock.id,
    pollAnswerBlockIds: answerBlocks.map((ans) => ans.id),
  };
}

function readAttachments(block: Blockly.Block): {
  attachments: AttachmentSpec[];
  attachmentBlockIds: string[];
  attachmentArgs: Record<string, ExprNode>[];
} {
  const blocks = stack(block, "ATTACHMENTS");
  const attachments: AttachmentSpec[] = [];
  const attachmentArgs: Record<string, ExprNode>[] = [];
  for (const att of blocks) {
    if (att.type === "message_attachment") {
      attachments.push({ filename: text(att, "FILENAME"), content: text(att, "CONTENT") });
      attachmentArgs.push({});
    } else if (att.type === "message_canvas") {
      const { spec, nodes } = readCanvasUse(att);
      const others = attachments.map(({ filename }) => filename);
      attachments.push({ ...spec, filename: uniqueFilename(spec.filename, others) });
      attachmentArgs.push(nodes);
    } else {
      throw new GenerateError(
        say(
          "Only file blocks can go in the files slot.",
          "Seuls des blocs de fichier peuvent aller dans l'emplacement des fichiers.",
        ),
        att.id,
      );
    }
  }
  return {
    attachments,
    attachmentBlockIds: blocks.map((att) => att.id),
    attachmentArgs,
  };
}

/** An embed names the file it shows, so two of a message cannot share a name. */
function uniqueFilename(filename: string, others: readonly string[]): string {
  const [name, extension] = filename.split(".");
  let unique = filename;
  for (let number = 2; others.includes(unique); number += 1) {
    unique = `${name}-${number}.${extension}`;
  }
  return unique;
}

function readCanvasUse(block: Blockly.Block): {
  spec: AttachmentSpec;
  nodes: Record<string, ExprNode>;
} {
  const id = text(block, "CANVAS");
  const canvas = botCanvases(block.workspace).find((entry) => entry.id === id);
  if (!canvas) {
    throw new GenerateError(
      id
        ? say(
            "The image this block sends was deleted.",
            "L'image que ce bloc envoie a été supprimée.",
          )
        : say("Choose the image to send.", "Choisissez l'image à envoyer."),
      block.id,
    );
  }
  const args: Record<string, Expr> = {};
  const nodes: Record<string, ExprNode> = {};
  for (const arg of canvas.args) {
    const input = canvasSlotInput(arg);
    const given = block.getInputTargetBlock(input);
    const isEmpty =
      !given?.isEnabled() || (given.type === "value_text" && !text(given, "TEXT").trim());
    if (!isEmpty) {
      const { expr, node } = value(block, input);
      args[arg.name] = expr;
      nodes[arg.name] = node;
    }
  }
  return {
    spec: {
      filename: canvasFilename(canvas),
      content: "",
      canvas: { id, args, in_embed: checked(block, "IN_EMBED") },
    },
    nodes,
  };
}

/** The canvases that messages of the program send. */
function usedCanvases(workspace: Blockly.Workspace, statements: unknown): BotCanvas[] {
  const ids = new Set<string>();
  const collect = (part: unknown): void => {
    if (typeof part !== "object" || part === null) {
      return;
    }
    for (const [key, entry] of Object.entries(part)) {
      if (key === "attachments") {
        for (const file of entry as AttachmentSpec[]) {
          if (file.canvas) {
            ids.add(file.canvas.id);
          }
        }
      } else {
        collect(entry);
      }
    }
  };
  collect(statements);
  return botCanvases(workspace).filter((canvas) => ids.has(canvas.id));
}

function readRichBody(
  block: Blockly.Block,
  allowPollAndFiles: boolean,
): {
  body: {
    content: string;
    embeds?: Embed[];
    components?: ComponentRow[];
    poll?: PollSpec;
    attachments?: AttachmentSpec[];
  };
  embeds?: EmbedNode[];
  components?: ComponentRowNode[];
  pollBlockId?: string;
  pollAnswerBlockIds?: string[];
  attachmentBlockIds?: string[];
  attachmentArgs?: Record<string, ExprNode>[];
} {
  const embeds = stack(block, "EMBEDS").map(readEmbed);
  const { components, nodes: componentNodes } = readComponents(block);
  const pollResult = allowPollAndFiles ? readPoll(block) : {};
  const attachmentResult = allowPollAndFiles
    ? readAttachments(block)
    : { attachments: [], attachmentBlockIds: [], attachmentArgs: [] };
  return {
    body: {
      content: text(block, "CONTENT"),
      ...(embeds.length > 0 ? { embeds: embeds.map((entry) => entry.embed) } : {}),
      ...(components.length > 0 ? { components } : {}),
      ...(pollResult.poll !== undefined ? { poll: pollResult.poll } : {}),
      ...(attachmentResult.attachments.length > 0
        ? { attachments: attachmentResult.attachments }
        : {}),
    },
    ...(embeds.length > 0 ? { embeds: embeds.map((entry) => entry.node) } : {}),
    ...(componentNodes.length > 0 ? { components: componentNodes } : {}),
    ...(pollResult.pollBlockId ? { pollBlockId: pollResult.pollBlockId } : {}),
    ...(pollResult.pollAnswerBlockIds ? { pollAnswerBlockIds: pollResult.pollAnswerBlockIds } : {}),
    ...(attachmentResult.attachmentBlockIds.length > 0
      ? {
          attachmentBlockIds: attachmentResult.attachmentBlockIds,
          attachmentArgs: attachmentResult.attachmentArgs,
        }
      : {}),
  };
}

function readModalInput(block: Blockly.Block): ModalInputSpec {
  if (block.type !== "modal_text_input") {
    throw new GenerateError(
      say(
        "Only modal input blocks can go inside a modal.",
        "Seuls des champs de formulaire peuvent aller dans un formulaire.",
      ),
      block.id,
    );
  }
  const placeholder = optionalText(block, "PLACEHOLDER");
  const valueText = optionalText(block, "VALUE");
  const minLength = optionalText(block, "MIN_LENGTH");
  const maxLength = optionalText(block, "MAX_LENGTH");
  return {
    id: text(block, "ID").trim(),
    label: text(block, "LABEL"),
    style: oneOf(block, "STYLE", TEXT_INPUT_STYLES),
    ...(placeholder !== undefined ? { placeholder } : {}),
    required: checked(block, "REQUIRED"),
    ...(minLength !== undefined ? { min_length: Number(minLength) } : {}),
    ...(maxLength !== undefined ? { max_length: Number(maxLength) } : {}),
    ...(valueText !== undefined ? { value: valueText } : {}),
  };
}

export function readStatement(block: Blockly.Block): { statement: Statement; node: StatementNode } {
  switch (block.type) {
    case "rss_subscription":
      return {
        statement: {
          type: "rss_subscription",
          url: text(block, "URL").trim(),
          enabled: checked(block, "ENABLED"),
        },
        node: { blockId: block.id },
      };
    case "rss_read":
      return {
        statement: {
          type: "rss_read",
          url: text(block, "URL").trim(),
          event_name: text(block, "NAME").trim(),
        },
        node: { blockId: block.id },
      };
    case "websub_publish":
      return {
        statement: {
          type: "websub_publish",
          url: text(block, "URL").trim(),
          hub: text(block, "HUB").trim(),
        },
        node: { blockId: block.id },
      };
    case "emit_custom_event": {
      const payload = value(block, "PAYLOAD");
      return {
        statement: {
          type: "emit_custom_event",
          name: text(block, "NAME").trim(),
          payload: payload.expr,
        },
        node: { blockId: block.id, expr: payload.node },
      };
    }
    case "flow_schedule_task": {
      const timestamp = value(block, "TIMESTAMP");
      const payload = value(block, "PAYLOAD");
      return {
        statement: {
          type: "schedule_task",
          timestamp: timestamp.expr,
          event_name: text(block, "NAME").trim(),
          payload: payload.expr,
          result_scope: oneOf(block, "RESULT_SCOPE", SCOPES),
          result_name: text(block, "RESULT_NAME").trim(),
        },
        node: { blockId: block.id, expr: timestamp.node },
      };
    }
    case "flow_cancel_task": {
      const taskId = value(block, "TASK_ID");
      return {
        statement: { type: "cancel_task", task_id: taskId.expr },
        node: { blockId: block.id, expr: taskId.node },
      };
    }
    case "reply":
      return {
        statement: {
          type: "reply",
          content: text(block, "CONTENT"),
          ephemeral: checked(block, "EPHEMERAL"),
        },
        node: { blockId: block.id },
      };
    case "reply_rich": {
      const rich = readRichBody(block, true);
      return {
        statement: {
          type: "reply",
          ...rich.body,
          ephemeral: checked(block, "EPHEMERAL"),
        },
        node: {
          blockId: block.id,
          embeds: rich.embeds,
          components: rich.components,
          pollBlockId: rich.pollBlockId,
          pollAnswerBlockIds: rich.pollAnswerBlockIds,
          attachmentBlockIds: rich.attachmentBlockIds,
          attachmentArgs: rich.attachmentArgs,
        },
      };
    }
    case "defer_interaction":
      return {
        statement: { type: "defer_interaction", ephemeral: checked(block, "EPHEMERAL") },
        node: { blockId: block.id },
      };
    case "followup_interaction": {
      const rich = readRichBody(block, true);
      return {
        statement: {
          type: "followup_interaction",
          ephemeral: checked(block, "EPHEMERAL"),
          ...rich.body,
        },
        node: {
          blockId: block.id,
          embeds: rich.embeds,
          components: rich.components,
          pollBlockId: rich.pollBlockId,
          pollAnswerBlockIds: rich.pollAnswerBlockIds,
          attachmentBlockIds: rich.attachmentBlockIds,
        },
      };
    }
    case "send_message":
      return {
        statement: {
          type: "send_message",
          channel_id: text(block, "CHANNEL_ID").trim(),
          content: text(block, "CONTENT"),
        },
        node: { blockId: block.id },
      };
    case "send_rich_message": {
      const rich = readRichBody(block, true);
      const replyTo = optionalText(block, "REPLY_TO");
      return {
        statement: {
          type: "send_message",
          channel_id: text(block, "CHANNEL_ID").trim(),
          ...rich.body,
          ...(replyTo !== undefined ? { reply_to_message_id: replyTo } : {}),
        },
        node: {
          blockId: block.id,
          embeds: rich.embeds,
          components: rich.components,
          pollBlockId: rich.pollBlockId,
          pollAnswerBlockIds: rich.pollAnswerBlockIds,
          attachmentBlockIds: rich.attachmentBlockIds,
          attachmentArgs: rich.attachmentArgs,
        },
      };
    }
    case "send_temporary_message":
      return {
        statement: {
          type: "send_temporary_message",
          channel_id: text(block, "CHANNEL_ID").trim(),
          content: text(block, "CONTENT"),
          delete_after_seconds: Math.trunc(num(block, "DELETE_AFTER_SECONDS")),
        },
        node: { blockId: block.id },
      };
    case "transfer_message":
      return {
        statement: {
          type: "transfer_message",
          kind: oneOf(block, "KIND", MESSAGE_TRANSFER_KINDS),
          source_channel_id: text(block, "SOURCE_CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
          destination_channel_id: text(block, "DESTINATION_CHANNEL_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "update_message": {
      const rich = readRichBody(block, false);
      return {
        statement: {
          type: "update_message",
          ...rich.body,
        },
        node: { blockId: block.id, embeds: rich.embeds, components: rich.components },
      };
    }
    case "edit_original_interaction_response": {
      const rich = readRichBody(block, false);
      return {
        statement: { type: "edit_original_interaction_response", ...rich.body },
        node: { blockId: block.id, embeds: rich.embeds, components: rich.components },
      };
    }
    case "delete_original_interaction_response":
      return {
        statement: { type: "delete_original_interaction_response" },
        node: { blockId: block.id },
      };
    case "show_modal": {
      const inputBlocks = stack(block, "INPUTS");
      return {
        statement: {
          type: "show_modal",
          id: text(block, "ID").trim(),
          title: text(block, "TITLE"),
          inputs: inputBlocks.map(readModalInput),
        },
        node: {
          blockId: block.id,
          modalInputBlockIds: inputBlocks.map((input) => input.id),
        },
      };
    }
    case "create_thread_from_message":
      return {
        statement: {
          type: "create_thread_from_message",
          name: text(block, "NAME"),
          ...readArchive(block),
        },
        node: { blockId: block.id },
      };
    case "create_thread":
      return {
        statement: {
          type: "create_thread",
          channel_id: text(block, "CHANNEL_ID").trim(),
          name: text(block, "NAME"),
          private: checked(block, "PRIVATE"),
          ...readArchive(block),
        },
        node: { blockId: block.id },
      };
    case "create_forum_post": {
      const embeds = stack(block, "EMBEDS").map(readEmbed);
      return {
        statement: {
          type: "create_forum_post",
          channel_id: text(block, "CHANNEL_ID").trim(),
          title: text(block, "TITLE"),
          content: text(block, "CONTENT"),
          ...(embeds.length > 0 ? { embeds: embeds.map((entry) => entry.embed) } : {}),
        },
        node: {
          blockId: block.id,
          ...(embeds.length > 0 ? { embeds: embeds.map((entry) => entry.node) } : {}),
        },
      };
    }
    case "join_thread":
      return {
        statement: {
          type: "join_thread",
          thread_id: text(block, "THREAD_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "create_channel": {
      const categoryId = optionalText(block, "CATEGORY_ID");
      const topic = optionalText(block, "TOPIC");
      const slowmode = Math.trunc(num(block, "SLOWMODE_SECONDS"));
      return {
        statement: {
          type: "create_channel",
          name: text(block, "NAME"),
          kind: oneOf(block, "KIND", GUILD_CHANNEL_KINDS),
          ...(categoryId ? { category_id: categoryId } : {}),
          ...(topic !== undefined ? { topic } : {}),
          ...(slowmode > 0 ? { slowmode_seconds: slowmode } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "create_temporary_voice": {
      const categoryId = optionalText(block, "CATEGORY_ID");
      const limit = Math.trunc(num(block, "USER_LIMIT"));
      return {
        statement: {
          type: "create_temporary_voice",
          name: text(block, "NAME"),
          ...(categoryId ? { category_id: categoryId } : {}),
          ...(limit === 0 ? {} : { user_limit: limit }),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_channel": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_channel",
          channel_id: text(block, "CHANNEL_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "set_channel_permission":
      return {
        statement: {
          type: "set_channel_permission",
          channel_id: text(block, "CHANNEL_ID").trim(),
          target_kind: oneOf(block, "TARGET_KIND", PERMISSION_TARGET_KINDS),
          target_id: text(block, "TARGET_ID").trim(),
          preset: oneOf(block, "PRESET", CHANNEL_PERMISSION_PRESETS),
        },
        node: { blockId: block.id },
      };
    case "update_thread": {
      const name = optionalText(block, "NAME");
      const archived = optionalBool(block, "ARCHIVED");
      const locked = optionalBool(block, "LOCKED");
      return {
        statement: {
          type: "update_thread",
          thread_id: text(block, "THREAD_ID").trim(),
          ...(name !== undefined ? { name } : {}),
          ...(archived !== undefined ? { archived } : {}),
          ...(locked !== undefined ? { locked } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "add_thread_member":
      return {
        statement: {
          type: "add_thread_member",
          thread_id: text(block, "THREAD_ID").trim(),
          member_id: text(block, "MEMBER_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "remove_thread_member":
      return {
        statement: {
          type: "remove_thread_member",
          thread_id: text(block, "THREAD_ID").trim(),
          member_id: text(block, "MEMBER_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "pin_message":
      return {
        statement: {
          type: "pin_message",
          channel_id: text(block, "CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "unpin_message":
      return {
        statement: {
          type: "unpin_message",
          channel_id: text(block, "CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "publish_message":
      return {
        statement: {
          type: "publish_message",
          channel_id: text(block, "CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "bulk_delete_messages":
      return {
        statement: {
          type: "bulk_delete_messages",
          channel_id: text(block, "CHANNEL_ID").trim(),
          count: Math.trunc(num(block, "COUNT")),
        },
        node: { blockId: block.id },
      };
    case "react":
      return {
        statement: { type: "react", emoji: text(block, "EMOJI").trim() },
        node: { blockId: block.id },
      };
    case "add_role":
      return {
        statement: { type: "add_role", role_id: text(block, "ROLE_ID").trim() },
        node: { blockId: block.id },
      };
    case "remove_role":
      return {
        statement: { type: "remove_role", role_id: text(block, "ROLE_ID").trim() },
        node: { blockId: block.id },
      };
    case "set_member_role": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "set_member_role",
          action: oneOf(block, "ACTION", ROLE_CHANGE_ACTIONS),
          member_id: text(block, "MEMBER_ID").trim(),
          role_id: text(block, "ROLE_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "create_role": {
      const color = optionalText(block, "COLOR");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "create_role",
          name: text(block, "NAME"),
          ...(color !== undefined ? { color } : {}),
          hoist: checked(block, "HOIST"),
          mentionable: checked(block, "MENTIONABLE"),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_role": {
      const color = optionalText(block, "COLOR");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_role",
          role_id: text(block, "ROLE_ID").trim(),
          name: text(block, "NAME"),
          ...(color !== undefined ? { color } : {}),
          hoist: checked(block, "HOIST"),
          mentionable: checked(block, "MENTIONABLE"),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "set_role_position": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "set_role_position",
          role_id: text(block, "ROLE_ID").trim(),
          position: Math.trunc(num(block, "POSITION")),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_guild": {
      const name = optionalText(block, "NAME");
      const icon = optionalText(block, "ICON");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_guild",
          ...(name !== undefined ? { name } : {}),
          ...(icon !== undefined ? { icon } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_guild_widget": {
      const channelMode = oneOf(block, "CHANNEL_MODE", ["keep", "set", "clear"] as const);
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_guild_widget",
          enabled: checked(block, "ENABLED"),
          ...(channelMode === "set" ? { channel_id: text(block, "CHANNEL_ID").trim() } : {}),
          ...(channelMode === "clear" ? { clear_channel: true } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_guild_rules_channel": {
      const channelMode = oneOf(block, "CHANNEL_MODE", ["set", "clear"] as const);
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_guild_rules_channel",
          ...(channelMode === "set" ? { channel_id: text(block, "CHANNEL_ID").trim() } : {}),
          ...(channelMode === "clear" ? { clear_channel: true } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_guild_public_updates_channel": {
      const channelMode = oneOf(block, "CHANNEL_MODE", ["set", "clear"] as const);
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_guild_public_updates_channel",
          ...(channelMode === "set" ? { channel_id: text(block, "CHANNEL_ID").trim() } : {}),
          ...(channelMode === "clear" ? { clear_channel: true } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_guild_system_channel": {
      const channelMode = oneOf(block, "CHANNEL_MODE", ["set", "clear"] as const);
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_guild_system_channel",
          ...(channelMode === "set" ? { channel_id: text(block, "CHANNEL_ID").trim() } : {}),
          ...(channelMode === "clear" ? { clear_channel: true } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_role": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_role",
          role_id: text(block, "ROLE_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "create_guild_sticker": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "create_guild_sticker",
          name: text(block, "NAME").trim(),
          description: text(block, "DESCRIPTION").trim(),
          tags: text(block, "TAGS").trim(),
          file_base64: text(block, "FILE_BASE64").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_guild_sticker": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_guild_sticker",
          sticker_id: text(block, "STICKER_ID").trim(),
          name: text(block, "NAME").trim(),
          description: text(block, "DESCRIPTION").trim(),
          tags: text(block, "TAGS").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "create_guild_emoji": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "create_guild_emoji",
          name: text(block, "NAME").trim(),
          image: text(block, "IMAGE").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_guild_emoji": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_guild_emoji",
          emoji_id: text(block, "EMOJI_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_guild_emoji": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_guild_emoji",
          emoji_id: text(block, "EMOJI_ID").trim(),
          name: text(block, "NAME").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_guild_sticker": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_guild_sticker",
          sticker_id: text(block, "STICKER_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "timeout_member":
      return {
        statement: {
          type: "timeout",
          member_id: text(block, "MEMBER_ID").trim(),
          seconds:
            Math.trunc(num(block, "MINUTES")) *
            TIMEOUT_UNITS[oneOf(block, "UNIT", TIMEOUT_UNIT_NAMES)],
          reason: text(block, "REASON"),
        },
        node: { blockId: block.id },
      };
    case "kick_member":
      return {
        statement: {
          type: "kick",
          member_id: text(block, "MEMBER_ID").trim(),
          reason: text(block, "REASON"),
        },
        node: { blockId: block.id },
      };
    case "ban_member":
      return {
        statement: {
          type: "ban",
          member_id: text(block, "MEMBER_ID").trim(),
          reason: text(block, "REASON"),
        },
        node: { blockId: block.id },
      };
    case "warn_member":
      return {
        statement: {
          type: "warn_member",
          member_id: text(block, "MEMBER_ID").trim(),
          reason: text(block, "REASON"),
        },
        node: { blockId: block.id },
      };
    case "remove_warning": {
      const number = value(block, "NUMBER");
      return {
        statement: {
          type: "remove_warning",
          member_id: text(block, "MEMBER_ID").trim(),
          number: number.expr,
        },
        node: { blockId: block.id, expr: number.node },
      };
    }
    case "clear_warnings":
      return {
        statement: { type: "clear_warnings", member_id: text(block, "MEMBER_ID").trim() },
        node: { blockId: block.id },
      };
    case "unban_user": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "unban",
          user_id: text(block, "USER_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "remove_timeout": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "remove_timeout",
          member_id: text(block, "MEMBER_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "set_nickname": {
      const nickname = optionalText(block, "NICKNAME");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "set_nickname",
          member_id: text(block, "MEMBER_ID").trim(),
          ...(nickname !== undefined ? { nickname } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "moderate_voice": {
      const channelId = optionalText(block, "CHANNEL_ID");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "moderate_voice",
          member_id: text(block, "MEMBER_ID").trim(),
          action: oneOf(block, "ACTION", VOICE_MOD_ACTIONS),
          ...(channelId ? { channel_id: channelId } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "create_automod_rule": {
      const customMessage = optionalText(block, "CUSTOM_MESSAGE");
      const alertChannelId = optionalText(block, "ALERT_CHANNEL_ID");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "create_automod_rule",
          name: text(block, "NAME"),
          keywords: text(block, "KEYWORDS"),
          ...(customMessage !== undefined ? { custom_message: customMessage } : {}),
          ...(alertChannelId ? { alert_channel_id: alertChannelId } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_automod_rule": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_automod_rule",
          rule_id: text(block, "RULE_ID").trim(),
          name: text(block, "NAME"),
          enabled: checked(block, "ENABLED"),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_automod_rule": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_automod_rule",
          rule_id: text(block, "RULE_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_triggering_message":
      return { statement: { type: "delete_message" }, node: { blockId: block.id } };
    case "edit_message": {
      const rich = readRichBody(block, false);
      return {
        statement: {
          type: "edit_message",
          channel_id: text(block, "CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
          ...rich.body,
        },
        node: { blockId: block.id, embeds: rich.embeds, components: rich.components },
      };
    }
    case "delete_message_by_id": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_message_by_id",
          channel_id: text(block, "CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "clear_reactions": {
      const emoji = optionalText(block, "EMOJI");
      return {
        statement: {
          type: "clear_reactions",
          channel_id: text(block, "CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
          ...(emoji ? { emoji } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "remove_user_reaction":
      return {
        statement: {
          type: "remove_user_reaction",
          channel_id: text(block, "CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
          user_id: text(block, "USER_ID").trim(),
          emoji: text(block, "EMOJI").trim(),
        },
        node: { blockId: block.id },
      };
    case "end_poll":
      return {
        statement: {
          type: "end_poll",
          channel_id: text(block, "CHANNEL_ID").trim(),
          message_id: text(block, "MESSAGE_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "create_invite": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "create_invite",
          channel_id: text(block, "CHANNEL_ID").trim(),
          max_age_seconds: Math.trunc(num(block, "MAX_AGE_SECONDS")),
          max_uses: Math.trunc(num(block, "MAX_USES")),
          temporary: checked(block, "TEMPORARY"),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_invite": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_invite",
          code: text(block, "CODE").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "create_scheduled_event": {
      const description = optionalText(block, "DESCRIPTION");
      const startsAt = optionalText(block, "STARTS_AT");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "create_scheduled_event",
          name: text(block, "NAME"),
          ...(description !== undefined ? { description } : {}),
          starts_in_minutes: Math.trunc(num(block, "STARTS_IN_MINUTES")),
          ...(startsAt !== undefined ? { starts_at: startsAt } : {}),
          duration_minutes: Math.trunc(num(block, "DURATION_MINUTES")),
          location: text(block, "LOCATION"),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_scheduled_event": {
      const description = optionalText(block, "DESCRIPTION");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_scheduled_event",
          event_id: text(block, "EVENT_ID").trim(),
          name: text(block, "NAME"),
          ...(description !== undefined ? { description } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_scheduled_event": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_scheduled_event",
          event_id: text(block, "EVENT_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "create_webhook": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "create_webhook",
          channel_id: text(block, "CHANNEL_ID").trim(),
          name: text(block, "NAME"),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_webhook": {
      const channelId = optionalText(block, "CHANNEL_ID");
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_webhook",
          webhook_id: text(block, "WEBHOOK_ID").trim(),
          name: text(block, "NAME"),
          ...(channelId !== undefined ? { channel_id: channelId.trim() } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "execute_webhook": {
      const thread_id = optionalText(block, "THREAD_ID");
      const username = optionalText(block, "USERNAME");
      const avatar_url = optionalText(block, "AVATAR_URL");
      const embeds = stack(block, "EMBEDS").map(readEmbed);
      return {
        statement: {
          type: "execute_webhook",
          webhook_id: text(block, "WEBHOOK_ID").trim(),
          ...(thread_id !== undefined ? { thread_id } : {}),
          ...(username !== undefined ? { username } : {}),
          ...(avatar_url !== undefined ? { avatar_url } : {}),
          content: text(block, "CONTENT"),
          embeds: embeds.map((entry) => entry.embed),
        },
        node: {
          blockId: block.id,
          ...(embeds.length > 0 ? { embeds: embeds.map((entry) => entry.node) } : {}),
        },
      };
    }
    case "delete_webhook": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_webhook",
          webhook_id: text(block, "WEBHOOK_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "create_stage_instance":
    case "update_stage_instance": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: block.type,
          channel_id: text(block, "CHANNEL_ID").trim(),
          topic: text(block, "TOPIC"),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "delete_stage_instance": {
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "delete_stage_instance",
          channel_id: text(block, "CHANNEL_ID").trim(),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "update_channel": {
      const name = optionalText(block, "NAME");
      const topic = optionalText(block, "TOPIC");
      const slowmode_seconds =
        block.getFieldValue("SLOWMODE_MODE") === "set"
          ? Math.trunc(num(block, "SLOWMODE_SECONDS"))
          : undefined;
      const reason = optionalText(block, "REASON");
      return {
        statement: {
          type: "update_channel",
          channel_id: text(block, "CHANNEL_ID").trim(),
          ...(name !== undefined ? { name } : {}),
          ...(topic !== undefined ? { topic } : {}),
          ...(slowmode_seconds !== undefined ? { slowmode_seconds } : {}),
          ...(reason !== undefined ? { reason } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "trigger_typing":
      return {
        statement: {
          type: "trigger_typing",
          channel_id: text(block, "CHANNEL_ID").trim(),
        },
        node: { blockId: block.id },
      };
    case "direct_message_member":
      return {
        statement: {
          type: "direct_message",
          member_id: text(block, "MEMBER_ID").trim(),
          content: text(block, "CONTENT"),
        },
        node: { blockId: block.id },
      };
    case "logic_if": {
      const cond = value(block, "CONDITION");
      const thenBranch = readStatements(block, "THEN");
      const elseBranch = readStatements(block, "ELSE");
      return {
        statement: {
          type: "if",
          condition: cond.expr,
          then: thenBranch.map((entry) => entry.statement),
          else: elseBranch.map((entry) => entry.statement),
        },
        node: {
          blockId: block.id,
          expr: cond.node,
          then: thenBranch.map((entry) => entry.node),
          else: elseBranch.map((entry) => entry.node),
        },
      };
    }
    case "logic_if_only": {
      const cond = value(block, "CONDITION");
      const thenBranch = readStatements(block, "THEN");
      return {
        statement: {
          type: "if",
          condition: cond.expr,
          then: thenBranch.map((entry) => entry.statement),
          else: [],
        },
        node: {
          blockId: block.id,
          expr: cond.node,
          then: thenBranch.map((entry) => entry.node),
          else: [],
        },
      };
    }
    case "logic_if_elseif": {
      const cond1 = value(block, "COND1");
      const then1 = readStatements(block, "THEN1");
      const cond2 = value(block, "COND2");
      const then2 = readStatements(block, "THEN2");
      const elseBranch = readStatements(block, "ELSE");
      const nestedElseIf: Statement = {
        type: "if",
        condition: cond2.expr,
        then: then2.map((entry) => entry.statement),
        else: elseBranch.map((entry) => entry.statement),
      };
      const nestedNode: StatementNode = {
        blockId: block.id,
        expr: cond2.node,
        then: then2.map((entry) => entry.node),
        else: elseBranch.map((entry) => entry.node),
      };
      return {
        statement: {
          type: "if",
          condition: cond1.expr,
          then: then1.map((entry) => entry.statement),
          else: [nestedElseIf],
        },
        node: {
          blockId: block.id,
          expr: cond1.node,
          then: then1.map((entry) => entry.node),
          else: [nestedNode],
        },
      };
    }
    case "logic_switch_three": {
      const valueExpr = value(block, "VALUE");
      const branches = collectionBranches(block.type, block.saveExtraState?.());
      const cases = collectionSlots(block.type, block.saveExtraState?.()).map((slot, index) => ({
        value: value(block, slot),
        thenBranch: readStatements(block, branches[index]),
      }));
      const defaultBranch = readStatements(block, "DEFAULT");
      return {
        statement: {
          type: "switch",
          value: valueExpr.expr,
          cases: cases.map((entry) => ({
            value: entry.value.expr,
            then: entry.thenBranch.map((statement) => statement.statement),
          })),
          default: defaultBranch.map((entry) => entry.statement),
        },
        node: {
          blockId: block.id,
          expr: valueExpr.node,
          exprs: cases.map((entry) => entry.value.node),
          cases: cases.map((entry) => entry.thenBranch.map((statement) => statement.node)),
          else: defaultBranch.map((entry) => entry.node),
        },
      };
    }
    case "variable_set": {
      const val = value(block, "VALUE");
      return {
        statement: {
          type: "set_variable",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          value: val.expr,
        },
        node: { blockId: block.id, expr: val.node },
      };
    }
    case "stored_variable_set": {
      const val = value(block, "VALUE");
      const name = value(block, "NAME");
      return {
        statement: {
          type: "set_stored_variable",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: name.expr,
          value: val.expr,
        },
        node: { blockId: block.id, expr: val.node },
      };
    }
    case "variable_set_ttl": {
      const val = value(block, "VALUE");
      const ttl = value(block, "TTL");
      return {
        statement: {
          type: "set_variable_ttl",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          value: val.expr,
          ttl_seconds: ttl.expr,
        },
        node: { blockId: block.id, expr: val.node },
      };
    }
    case "variable_change": {
      const by = value(block, "BY");
      return {
        statement: {
          type: "change_variable",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          by: by.expr,
        },
        node: { blockId: block.id, expr: by.node },
      };
    }
    case "variable_compare_and_set": {
      const expected = value(block, "EXPECTED");
      const next = value(block, "VALUE");
      return {
        statement: {
          type: "compare_and_set_variable",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          expected: expected.expr,
          value: next.expr,
          result_var: text(block, "RESULT_VAR").trim(),
        },
        node: { blockId: block.id, expr: expected.node },
      };
    }
    case "variable_delete":
      return {
        statement: {
          type: "delete_variable",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
        },
        node: { blockId: block.id },
      };
    case "variable_list_append": {
      const item = value(block, "ITEM");
      return {
        statement: {
          type: "append_variable_list",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          item: item.expr,
          unique: checked(block, "UNIQUE"),
        },
        node: { blockId: block.id, expr: item.node },
      };
    }
    case "variable_list_remove": {
      const item = value(block, "ITEM");
      return {
        statement: {
          type: "remove_variable_list",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          item: item.expr,
        },
        node: { blockId: block.id, expr: item.node },
      };
    }
    case "variable_object_set": {
      const key = value(block, "KEY");
      const objectValue = value(block, "VALUE");
      return {
        statement: {
          type: "set_variable_object_field",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          key: key.expr,
          value: objectValue.expr,
        },
        node: { blockId: block.id, expr: key.node },
      };
    }
    case "storage_transaction": {
      const actions = readStatements(block, "ACTIONS");
      return {
        statement: { type: "transaction", actions: actions.map((entry) => entry.statement) },
        node: { blockId: block.id, then: actions.map((entry) => entry.node) },
      };
    }
    case "mutex_acquire": {
      const ttl = value(block, "TTL");
      return {
        statement: {
          type: "acquire_mutex",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          ttl_seconds: ttl.expr,
          result_var: text(block, "RESULT_VAR").trim(),
        },
        node: { blockId: block.id, expr: ttl.node },
      };
    }
    case "mutex_release": {
      const token = value(block, "TOKEN");
      return {
        statement: {
          type: "release_mutex",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          token: token.expr,
        },
        node: { blockId: block.id, expr: token.node },
      };
    }
    case "score_set": {
      const participant = value(block, "PARTICIPANT");
      const score = value(block, "SCORE");
      return {
        statement: {
          type: "set_score",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          participant: participant.expr,
          score: score.expr,
        },
        node: { blockId: block.id, expr: participant.node },
      };
    }
    case "score_change": {
      const participant = value(block, "PARTICIPANT");
      const by = value(block, "BY");
      return {
        statement: {
          type: "change_score",
          scope: oneOf(block, "SCOPE", SCOPES),
          name: text(block, "NAME"),
          participant: participant.expr,
          by: by.expr,
        },
        node: { blockId: block.id, expr: participant.node },
      };
    }
    case "flow_wait":
      return {
        statement: { type: "wait", seconds: Math.trunc(num(block, "SECONDS")) },
        node: { blockId: block.id },
      };
    case "flow_wait_until": {
      const timestamp = value(block, "TIMESTAMP");
      return {
        statement: { type: "wait_until", timestamp: timestamp.expr },
        node: { blockId: block.id, expr: timestamp.node },
      };
    }
    case "flow_debug_log":
      return {
        statement: { type: "debug_log", message: text(block, "MESSAGE") },
        node: { blockId: block.id },
      };
    case "flow_trace_branch":
      return {
        statement: { type: "trace_branch", label: text(block, "LABEL") },
        node: { blockId: block.id },
      };
    case "flow_measure_duration": {
      const actions = readStatements(block, "ACTIONS");
      return {
        statement: {
          type: "measure_duration",
          label: text(block, "LABEL"),
          actions: actions.map((entry) => entry.statement),
        },
        node: { blockId: block.id, then: actions.map((entry) => entry.node) },
      };
    }
    case "flow_increment_metric": {
      const by = value(block, "BY");
      return {
        statement: { type: "increment_metric", name: text(block, "NAME"), by: by.expr },
        node: { blockId: block.id, expr: by.node },
      };
    }
    case "flow_sample": {
      const actions = readStatements(block, "ACTIONS");
      return {
        statement: {
          type: "sample",
          rate_percent: Math.trunc(num(block, "RATE")),
          actions: actions.map((entry) => entry.statement),
        },
        node: { blockId: block.id, then: actions.map((entry) => entry.node) },
      };
    }
    case "flow_notify_owner":
      return {
        statement: { type: "notify_owner", message: text(block, "MESSAGE") },
        node: { blockId: block.id },
      };
    case "flow_assert": {
      const condition = value(block, "CONDITION");
      const message = optionalValue(block, "MESSAGE");
      return {
        statement: {
          type: "assert",
          condition: condition.expr,
          message: message?.expr ?? { type: "text", value: "" },
        },
        node: { blockId: block.id, expr: condition.node },
      };
    }
    case "flow_throw": {
      const message = optionalValue(block, "MESSAGE");
      return {
        statement: { type: "throw", message: message?.expr ?? { type: "text", value: "" } },
        node: { blockId: block.id, expr: message?.node },
      };
    }
    case "flow_try_catch": {
      const tryBranch = readStatements(block, "TRY");
      const catchBranch = readStatements(block, "CATCH");
      return {
        statement: {
          type: "try_catch",
          try: tryBranch.map((entry) => entry.statement),
          catch: catchBranch.map((entry) => entry.statement),
          error_var: text(block, "ERROR_VAR").trim(),
        },
        node: {
          blockId: block.id,
          then: tryBranch.map((entry) => entry.node),
          else: catchBranch.map((entry) => entry.node),
        },
      };
    }
    case "subflow_call": {
      const callArguments = ["ARG1", "ARG2", "ARG3"].map((input) => optionalValue(block, input));
      const lastArgument = callArguments.reduce(
        (last, argument, index) => (argument ? index : last),
        -1,
      );
      return {
        statement: {
          type: "call_subflow",
          name: text(block, "NAME").trim(),
          ...(lastArgument >= 0
            ? {
                arguments: callArguments
                  .slice(0, lastArgument + 1)
                  .map((argument) => argument?.expr ?? { type: "text", value: "" }),
              }
            : {}),
        },
        node: {
          blockId: block.id,
          expr: callArguments[0]?.node,
        },
      };
    }
    case "flow_return": {
      const result = optionalValue(block, "VALUE");
      return {
        statement: { type: "return", ...(result ? { value: result.expr } : {}) },
        node: { blockId: block.id, expr: result?.node },
      };
    }
    case "suggest_choices": {
      const list = value(block, "LIST");
      return {
        statement: {
          type: "suggest",
          list: list.expr,
          only_matching: checked(block, "ONLY_MATCHING"),
        },
        node: { blockId: block.id, expr: list.node },
      };
    }
    case "ask_confirmation": {
      const thenBranch = readStatements(block, "THEN");
      const elseBranch = readStatements(block, "ELSE");
      return {
        statement: {
          type: "confirm",
          content: text(block, "CONTENT"),
          ephemeral: checked(block, "EPHEMERAL"),
          yes_label: text(block, "YES_LABEL"),
          no_label: text(block, "NO_LABEL"),
          style: oneOf(block, "STYLE", BUTTON_STYLES),
          then: thenBranch.map((entry) => entry.statement),
          else: elseBranch.map((entry) => entry.statement),
        },
        node: {
          blockId: block.id,
          then: thenBranch.map((entry) => entry.node),
          else: elseBranch.map((entry) => entry.node),
        },
      };
    }
    case "show_pages": {
      const list = value(block, "LIST");
      return {
        statement: {
          type: "paginate",
          title: text(block, "TITLE"),
          list: list.expr,
          per_page: Math.trunc(num(block, "PER_PAGE")),
          ephemeral: checked(block, "EPHEMERAL"),
        },
        node: { blockId: block.id, expr: list.node },
      };
    }
    case "flow_stop":
      return { statement: { type: "stop" }, node: { blockId: block.id } };
    case "flow_repeat": {
      const count = value(block, "COUNT");
      const indexVar = optionalText(block, "INDEX_VAR");
      const body = readStatements(block, "DO");
      return {
        statement: {
          type: "repeat",
          count: count.expr,
          ...(indexVar !== undefined ? { index_var: indexVar } : {}),
          do: body.map((entry) => entry.statement),
        },
        node: {
          blockId: block.id,
          expr: count.node,
          then: body.map((entry) => entry.node),
        },
      };
    }
    case "flow_while": {
      const condition = value(block, "CONDITION");
      const body = readStatements(block, "DO");
      return {
        statement: {
          type: "while",
          condition: condition.expr,
          max_turns: Math.trunc(num(block, "MAX_TURNS")),
          do: body.map((entry) => entry.statement),
        },
        node: {
          blockId: block.id,
          expr: condition.node,
          then: body.map((entry) => entry.node),
        },
      };
    }
    case "flow_for_each": {
      const list = value(block, "LIST");
      const body = readStatements(block, "DO");
      return {
        statement: {
          type: "for_each",
          list: list.expr,
          separator: text(block, "SEPARATOR"),
          item_var: text(block, "ITEM_VAR").trim(),
          do: body.map((entry) => entry.statement),
        },
        node: {
          blockId: block.id,
          expr: list.node,
          then: body.map((entry) => entry.node),
        },
      };
    }
    case "flow_for_each_value": {
      const list = value(block, "LIST");
      const indexVar = optionalText(block, "INDEX_VAR");
      const body = readStatements(block, "DO");
      return {
        statement: {
          type: "for_each_value",
          list: list.expr,
          item_var: text(block, "ITEM_VAR").trim(),
          ...(indexVar !== undefined ? { index_var: indexVar } : {}),
          do: body.map((entry) => entry.statement),
        },
        node: {
          blockId: block.id,
          expr: list.node,
          then: body.map((entry) => entry.node),
        },
      };
    }
    case "flow_break":
      return { statement: { type: "break" }, node: { blockId: block.id } };
    case "flow_continue":
      return { statement: { type: "continue" }, node: { blockId: block.id } };
    case "flow_cooldown":
    case "flow_throttle": {
      const seconds = value(block, "SECONDS");
      const onCooldown = readStatements(block, "ON_COOLDOWN");
      return {
        statement: {
          type: "cooldown",
          scope: oneOf(block, "SCOPE", SCOPES),
          key: text(block, "NAME").trim(),
          seconds: seconds.expr,
          on_cooldown: onCooldown.map((entry) => entry.statement),
        },
        node: {
          blockId: block.id,
          expr: seconds.node,
          then: onCooldown.map((entry) => entry.node),
        },
      };
    }
    case "flow_parallel": {
      const actions = readStatements(block, "ACTIONS");
      return {
        statement: { type: "parallel", actions: actions.map((entry) => entry.statement) },
        node: { blockId: block.id, then: actions.map((entry) => entry.node) },
      };
    }
    case "flow_retry": {
      const actions = readStatements(block, "ACTIONS");
      return {
        statement: {
          type: "retry",
          attempts: Math.trunc(num(block, "ATTEMPTS")),
          backoff_seconds: Math.trunc(num(block, "BACKOFF")),
          actions: actions.map((entry) => entry.statement),
        },
        node: { blockId: block.id, then: actions.map((entry) => entry.node) },
      };
    }
    case "flow_action_timeout": {
      const actions = readStatements(block, "ACTIONS");
      return {
        statement: {
          type: "action_timeout",
          seconds: Math.trunc(num(block, "SECONDS")),
          actions: actions.map((entry) => entry.statement),
        },
        node: { blockId: block.id, then: actions.map((entry) => entry.node) },
      };
    }
    case "flow_debounce": {
      const seconds = value(block, "SECONDS");
      const payload = value(block, "PAYLOAD");
      return {
        statement: {
          type: "debounce",
          scope: oneOf(block, "SCOPE", SCOPES),
          key: text(block, "NAME").trim(),
          seconds: seconds.expr,
          event_name: text(block, "EVENT").trim(),
          payload: payload.expr,
        },
        node: { blockId: block.id, expr: seconds.node, exprs: [payload.node] },
      };
    }
    case "flow_http_request": {
      const query = text(block, "QUERY");
      const headers = text(block, "HEADERS");
      const body = text(block, "BODY");
      const auth = text(block, "AUTH");
      const authValue = text(block, "AUTH_VALUE");
      const pageParameter = text(block, "PAGE_PARAMETER").trim();
      const retryAttempts = optionalInteger(block, "RETRY_ATTEMPTS") ?? 1;
      const timeoutSeconds = optionalInteger(block, "TIMEOUT");
      return {
        statement: {
          type: "http_request",
          method: oneOf(block, "METHOD", HTTP_METHODS),
          url: text(block, "URL").trim(),
          ...(query.trim() ? { query } : {}),
          ...(headers.trim() ? { headers } : {}),
          ...(auth !== "none" && authValue.trim()
            ? {
                auth:
                  auth === "bearer"
                    ? { type: "bearer" as const, token: authValue }
                    : { type: "basic" as const, credentials: authValue },
              }
            : {}),
          ...(retryAttempts > 1
            ? {
                retry: {
                  attempts: retryAttempts,
                  backoff_seconds: optionalInteger(block, "RETRY_BACKOFF") ?? 1,
                },
              }
            : {}),
          ...(timeoutSeconds !== undefined ? { timeout_seconds: timeoutSeconds } : {}),
          ...(pageParameter
            ? {
                pagination: {
                  page_parameter: pageParameter,
                  start_page: optionalInteger(block, "PAGE_START") ?? 1,
                  max_pages: optionalInteger(block, "PAGE_MAX") ?? 1,
                  stop_on_empty: checked(block, "PAGE_STOP_EMPTY"),
                },
              }
            : {}),
          ...(body.trim() ? { body } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "flow_http_json_request": {
      const query = text(block, "QUERY");
      const headers = text(block, "HEADERS");
      const json = value(block, "JSON");
      const auth = text(block, "AUTH");
      const authValue = text(block, "AUTH_VALUE");
      const pageParameter = text(block, "PAGE_PARAMETER").trim();
      const retryAttempts = optionalInteger(block, "RETRY_ATTEMPTS") ?? 1;
      const timeoutSeconds = optionalInteger(block, "TIMEOUT");
      return {
        statement: {
          type: "http_request",
          method: oneOf(block, "METHOD", HTTP_METHODS),
          url: text(block, "URL").trim(),
          ...(query.trim() ? { query } : {}),
          ...(headers.trim() ? { headers } : {}),
          ...(auth !== "none" && authValue.trim()
            ? {
                auth:
                  auth === "bearer"
                    ? { type: "bearer" as const, token: authValue }
                    : { type: "basic" as const, credentials: authValue },
              }
            : {}),
          ...(retryAttempts > 1
            ? {
                retry: {
                  attempts: retryAttempts,
                  backoff_seconds: optionalInteger(block, "RETRY_BACKOFF") ?? 1,
                },
              }
            : {}),
          ...(timeoutSeconds !== undefined ? { timeout_seconds: timeoutSeconds } : {}),
          ...(pageParameter
            ? {
                pagination: {
                  page_parameter: pageParameter,
                  start_page: optionalInteger(block, "PAGE_START") ?? 1,
                  max_pages: optionalInteger(block, "PAGE_MAX") ?? 1,
                  stop_on_empty: checked(block, "PAGE_STOP_EMPTY"),
                },
              }
            : {}),
          json_body: json.expr,
        },
        node: { blockId: block.id, expr: json.node },
      };
    }
    case "flow_discord_read":
      return {
        statement: {
          type: "discord_read",
          kind: oneOf(block, "KIND", DISCORD_READ_KINDS),
          ...(text(block, "IDENTIFIER").trim()
            ? { identifier: text(block, "IDENTIFIER").trim() }
            : {}),
          ...(text(block, "AUXILIARY_ID").trim()
            ? { auxiliary_id: text(block, "AUXILIARY_ID").trim() }
            : {}),
          attachment_index: Math.trunc(num(block, "ATTACHMENT_INDEX")),
          limit: Math.trunc(num(block, "LIMIT")),
        },
        node: { blockId: block.id },
      };
    case "flow_webhook_response": {
      const status = Math.trunc(num(block, "STATUS"));
      const headers = text(block, "HEADERS");
      const body = text(block, "BODY");
      return {
        statement: {
          type: "webhook_response",
          status,
          ...(headers.trim() ? { headers } : {}),
          ...(body.trim() ? { body } : {}),
        },
        node: { blockId: block.id },
      };
    }
    case "flow_webhook_json_response": {
      const status = Math.trunc(num(block, "STATUS"));
      const headers = text(block, "HEADERS");
      const json = value(block, "JSON");
      return {
        statement: {
          type: "webhook_response",
          status,
          ...(headers.trim() ? { headers } : {}),
          json_body: json.expr,
        },
        node: { blockId: block.id, expr: json.node },
      };
    }
    default:
      throw new GenerateError(
        say("This block cannot be used as an action.", "Ce bloc ne peut pas servir d'action."),
        block.id,
      );
  }
}

/**
 * Turn the editor's blocks into the program the server runs, along with a
 * source map from server error locations back to Blockly block IDs.
 *
 * @throws {GenerateError} when an attached block is incomplete.
 */
export function generateProgramWithMap(workspace: Blockly.Workspace): {
  program: Program;
  map: ProgramMap;
} {
  const handlers: Handler[] = [];
  const handlerNodes: HandlerNode[] = [];
  const subflows: Subflow[] = [];
  const subflowNodes: SubflowNode[] = [];

  for (const block of workspace.getTopBlocks(true)) {
    if (!block.isEnabled()) {
      continue;
    }
    if (block.type === "subflow_def") {
      const actions = readStatements(block, "ACTIONS");
      const parameters = subflowParameters(block);
      subflows.push({
        name: text(block, "NAME").trim(),
        ...(parameters.length > 0 ? { parameters } : {}),
        actions: actions.map((entry) => entry.statement),
      });
      subflowNodes.push({
        defBlockId: block.id,
        actions: actions.map((entry) => entry.node),
      });
      continue;
    }
    const parsedTrigger = readTriggerWithMap(block);
    if (!parsedTrigger) {
      continue;
    }
    const actions = readStatements(block, "ACTIONS");
    handlers.push({
      trigger: parsedTrigger.trigger,
      actions: actions.map((entry) => entry.statement),
    });
    handlerNodes.push({
      triggerBlockId: block.id,
      optionBlockIds: parsedTrigger.optionBlockIds,
      actions: actions.map((entry) => entry.node),
    });
  }
  const canvases = usedCanvases(workspace, [handlers, subflows]);
  return {
    program: {
      handlers,
      ...(subflows.length > 0 ? { subflows } : {}),
      ...(canvases.length > 0 ? { canvases: canvases.map(programCanvas) } : {}),
    },
    map: {
      handlers: handlerNodes,
      ...(subflowNodes.length > 0 ? { subflows: subflowNodes } : {}),
      ...(canvases.length > 0 ? { canvases } : {}),
    },
  };
}

/**
 * Turn the editor's blocks into the program the server runs. Triggers are
 * ordered top to bottom, as the server numbers them in its error messages.
 * Blocks that are not attached to a trigger are ignored.
 *
 * @throws {GenerateError} when an attached block is incomplete.
 */
export function generateProgram(workspace: Blockly.Workspace): Program {
  return generateProgramWithMap(workspace).program;
}

/** Resolve a server `ErrorLocation` to the most specific Blockly block ID. */
export function resolveErrorBlockId(map: ProgramMap, location: ErrorLocation): string | null {
  if (location.canvas !== undefined) {
    return null;
  }
  let best: string;
  let list: StatementNode[];

  if (location.subflow !== undefined) {
    const subflow = map.subflows?.[location.subflow];
    if (!subflow) {
      return null;
    }
    best = subflow.defBlockId;
    list = subflow.actions;
  } else {
    const handler = map.handlers[location.handler];
    if (!handler) {
      return null;
    }
    best = handler.triggerBlockId;
    if (location.option !== undefined) {
      return handler.optionBlockIds[location.option] ?? best;
    }
    list = handler.actions;
  }

  let currentStmt: StatementNode | undefined;
  let currentExpr: ExprNode | undefined;
  for (const stepRef of location.steps ?? []) {
    const stmt = list[stepRef.index];
    if (!stmt) {
      return best;
    }
    best = stmt.blockId;
    currentStmt = stmt;
    currentExpr = stepRef.case === undefined ? stmt.expr : stmt.exprs?.[stepRef.case];
    if (stepRef.branch === "then") {
      list = (stepRef.case === undefined ? stmt.then : stmt.cases?.[stepRef.case]) ?? [];
    } else if (stepRef.branch === "else") {
      list = stmt.else ?? [];
    }
  }

  if (!currentStmt) {
    return best;
  }

  if (location.expr && location.expr.length > 0 && currentExpr) {
    let exprNode: ExprNode | undefined = location.expr[0] === 0 ? currentExpr : undefined;
    for (let i = 1; exprNode && i < location.expr.length; i += 1) {
      best = exprNode.blockId;
      exprNode = exprNode.children[location.expr[i]];
    }
    if (exprNode) {
      best = exprNode.blockId;
    }
    return best;
  }

  if (location.embed) {
    const embedNode = currentStmt.embeds?.[location.embed.index];
    if (embedNode) {
      best = embedNode.blockId;
      const part = location.embed.part;
      if (part) {
        switch (part.type) {
          case "title_url":
            return embedNode.titleUrlBlockId ?? best;
          case "author":
            return embedNode.authorBlockId ?? best;
          case "footer":
            return embedNode.footerBlockId ?? best;
          case "thumbnail":
            return embedNode.thumbnailBlockId ?? best;
          case "image":
            return embedNode.imageBlockId ?? best;
          case "field":
            return embedNode.fieldBlockIds[part.index] ?? best;
        }
      }
    }
    return best;
  }

  if (location.component) {
    const topNode = currentStmt.components?.[location.component.row];
    const rowNode =
      location.component.child === undefined
        ? topNode
        : (topNode?.children?.[location.component.child] ?? topNode);
    if (rowNode) {
      best = rowNode.blockId;
      if (location.component.button !== undefined) {
        best = rowNode.buttonBlockIds?.[location.component.button] ?? best;
      } else if (location.component.option !== undefined) {
        best = rowNode.optionBlockIds?.[location.component.option] ?? best;
      }
    }
  }

  return best;
}

/** Find enabled trigger blocks whose required privileged intent is disabled on Discord. */
export function findMissingIntents(
  workspace: Blockly.Workspace,
  intents: BotIntents,
): MissingIntent[] {
  const missing: MissingIntent[] = [];
  for (const block of workspace.getTopBlocks(true)) {
    if (!block.isEnabled()) {
      continue;
    }
    if (
      (block.type === "member_join" ||
        block.type === "member_leave" ||
        block.type === "member_update") &&
      !intents.members
    ) {
      missing.push({
        intent: "members",
        label: "Server Members Intent",
        blockId: block.id,
        message: say(
          "Server Members Intent is disabled in the Discord developer portal. Enable it under Bot before saving.",
          "Server Members Intent est désactivé dans le portail développeur de Discord. Activez-le dans Bot avant d'enregistrer.",
        ),
      });
    } else if (
      (block.type === "message_contains" ||
        block.type === "message_create" ||
        block.type === "message_edit") &&
      !intents.message_content
    ) {
      missing.push({
        intent: "message_content",
        label: "Message Content Intent",
        blockId: block.id,
        message: say(
          "Message Content Intent is disabled in the Discord developer portal. Enable it under Bot before saving.",
          "Message Content Intent est désactivé dans le portail développeur de Discord. Activez-le dans Bot avant d'enregistrer.",
        ),
      });
    }
  }
  return missing;
}
