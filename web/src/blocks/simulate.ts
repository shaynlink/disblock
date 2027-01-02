import { drawCanvas } from "../canvas/resolve.ts";
import { FeedError, SAMPLE_FEED, parseFeed, parseXml, stringifyXml } from "./feeds.ts";
import { DISCORD_LIMITS } from "../discord/discordLimits.ts";
import { convertBase, decodeText, encodeText } from "./encoding.ts";
import { decodeHtml, escapeHtml, htmlToMarkdown, markdownToHtml, stripHtml } from "./html.ts";
import { SimulationError } from "./simulationError.ts";
import { replaceMany } from "./textReplacements.ts";
import type {
  AttachmentSpec,
  ButtonSpec,
  CommandOption,
  CommandPermission,
  ComponentRow,
  Embed,
  Expr,
  ImageSpec,
  ModalInputSpec,
  PollSpec,
  Program,
  Scope,
  Statement,
  Trigger,
} from "../types.ts";
import type { Locale } from "../i18n/locales.ts";
import { commandOptions } from "./autocomplete.ts";
import { serverTriggerLabel } from "./activity.ts";
import type { ProgramMap, StatementNode } from "./generate.ts";
import { type ListPages, answerButtons, listPage, pageItems } from "./ownButtons.ts";
import { statementBranches } from "./nestedStatements.ts";
import { type PreviewAttachment, type PreviewMessage, triggerLabel } from "./preview.ts";
import {
  type SimWarning,
  type SimWarnings,
  warnedMember,
  warningDetails,
  warningLine,
  withWarning,
} from "./simulateWarnings.ts";
import { type Watermark, applyLayoutWatermark, applyWatermark } from "./watermark.ts";
import {
  actionWord,
  channelKindWord,
  messageKindWord,
  presetWord,
  say,
  targetKindWord,
} from "./wording.ts";
import { type Pair, pairText } from "../i18n/catalog.ts";
import { isLayout } from "../discord/layout.ts";

const COMMAND_PERMISSION_LABELS: Readonly<Record<CommandPermission, Pair>> = {
  everyone: { en: "Everyone", fr: "Tout le monde" },
  manage_messages: { en: "Manage Messages", fr: "Gérer les messages" },
  kick_members: { en: "Kick Members", fr: "Expulser des membres" },
  ban_members: { en: "Ban Members", fr: "Bannir des membres" },
  moderate_members: { en: "Moderate Members", fr: "Exclure temporairement des membres" },
  manage_channels: { en: "Manage Channels", fr: "Gérer les salons" },
  manage_roles: { en: "Manage Roles", fr: "Gérer les rôles" },
  manage_guild: { en: "Manage Server", fr: "Gérer le serveur" },
  administrator: { en: "Administrator", fr: "Administrateur" },
};

/** Who may use a command, as Discord names the permission. */
export function commandPermissionLabel(permission: CommandPermission, locale: Locale): string {
  return pairText(COMMAND_PERMISSION_LABELS[permission], locale);
}

export function hasSimulatedPermission(
  permission: CommandPermission,
  granted: ReadonlySet<CommandPermission>,
): boolean {
  if (permission === "everyone") return true;
  return granted.has("administrator") || granted.has(permission);
}

const MAX_SIMULATED_EFFECTS = 50;
/** What `{error.message}` shows outside of a failed run, in the words the bot would use. */
function sampleFailure(): string {
  return say(
    "could not ban the member: the bot is missing a permission, or its role is below the role it manages",
    "impossible de bannir le membre : il manque une permission au bot, ou son rôle est sous le rôle qu'il gère",
  );
}

/** The triggers whose run has someone, or a message, to reply to. */
const ANSWERABLE_TRIGGERS: ReadonlySet<Trigger["type"]> = new Set<Trigger["type"]>([
  "slash_command",
  "slash_subcommand",
  "user_command",
  "message_command",
  "modal_submit",
  "button_click",
  "select_menu",
  "message_contains",
  "message_create",
  "message_edit",
  "reaction_add",
  "reaction_remove",
]);

const MAX_SUBFLOW_DEPTH = 8;
const MAX_CUSTOM_EVENT_DEPTH = 8;

export type SimValue = string | number | boolean | null;

export interface SimulationInput {
  userName: string;
  userId: string;
  userTag?: string;
  userAvatar?: string;
  channelId: string;
  channelName: string;
  channelType?: string;
  channelTopic?: string;
  channelParentId?: string;
  channelIsNsfw?: boolean;
  messageAuthorId?: string;
  messageAuthorName?: string;
  messageAuthorTag?: string;
  messageAuthorAvatar?: string;
  roleIds: string[];
  userIsBot?: boolean;
  memberPermissions?: CommandPermission[];
  memberTimeoutUntil?: number;
  memberJoinedAt?: number;
  messageAttachmentUrls?: string[];
  messageEmbeds?: Array<Record<string, unknown>>;
  reactionEmoji?: string;
  reactionEmojiName?: string;
  reactionEmojiId?: string;
  options: Record<string, string>;
  variables: Record<string, SimValue>;
  /** The warnings that members have before the run. */
  warnings?: SimWarnings;
  selected?: string;
  /** The bot's plan adds "Made with Disblock" to its embeds. */
  watermark?: Watermark | null;
  feedXml?: string;
  httpResponse?: {
    status: number;
    ok?: boolean;
    body?: string;
    json?: unknown;
    headers?: Record<string, string>;
  };
  /** The run that a "when a run fails" trigger follows. */
  failedRun?: { message: string; trigger: string; answerable: boolean };
  webhook?: {
    name?: string;
    method?: string;
    body?: string;
    json?: unknown;
    headers?: Record<string, string>;
    query?: Record<string, string>;
  };
}

export interface SimulatedAction {
  type: string;
  summary: string;
}

export interface SimulatedVariableWrite {
  scope: Scope;
  name: string;
  value: SimValue;
}

export interface SimulatedTraceStep {
  blockId?: string;
  stepType: string;
  outcome: "ran" | "branch_then" | "branch_else" | "subflow" | "stopped" | "error";
  detail: string;
}

export interface SimulationResult {
  trigger: string;
  messages: PreviewMessage[];
  actions: SimulatedAction[];
  variableWrites: SimulatedVariableWrite[];
  /** The warnings that members have after the run. */
  warnings: SimWarnings;
  trace: SimulatedTraceStep[];
  webhookResponse?: {
    status: number;
    headers: Array<[string, string]>;
    body?: string;
  };
  /** What goes on once the person answers the question this run ended with. */
  waiting?: WaitingRun;
  error: string | null;
}

interface Branch {
  statements: Statement[];
  nodes?: StatementNode[];
}

export interface WaitingRun {
  handlerIndex: number;
  input: SimulationInput;
  state: SimState;
  confirmed: Branch;
  declined: Branch;
}

interface SimState {
  roles: Set<string>;
  permissions: Set<CommandPermission>;
  locals: Map<string, SimValue>;
  persistentVars: Map<Exclude<Scope, "local">, Map<string, SimValue>>;
  writes: Map<string, SimulatedVariableWrite>;
  /** Replaced at each change, never modified. */
  warnings: SimWarnings;
  createdChannelId?: string;
  createdChannelName?: string;
  createdRoleId?: string;
  createdRoleName?: string;
  createdInviteCode?: string;
  createdEventId?: string;
  createdWebhookId?: string;
  createdTaskId?: string;
  subflowDepth: number;
  customEventDepth: number;
  customEventPayload?: unknown;
  returning: boolean;
  returnValue?: SimValue;
  stopped: boolean;
  /** The names of the choices suggested so far. */
  suggestions: Set<string>;
  loopSignal?: "break" | "continue";
  cooldownRemaining?: number;
  cooldownUntil?: number;
  httpRequests: number;
  mutexSequence: number;
  /** Work done so far, as the bot counts it: see `MAX_RUN_WORK`. */
  work: number;
  httpResponse?: {
    status: number;
    ok: boolean;
    body: string;
    json?: unknown;
    headers: Record<string, string>;
  };
  webhookResponse?: {
    status: number;
    headers: Array<[string, string]>;
    body?: string;
  };
}

function lookupSimJsonPath(value: unknown, path: string): string | null {
  if (!path) {
    return null;
  }
  let current: unknown = value;
  for (const segment of path.split(".")) {
    if (!segment || current == null) {
      return null;
    }
    if (Array.isArray(current)) {
      if (!/^\d+$/.test(segment)) {
        return null;
      }
      const idx = Number(segment);
      if (idx < 0 || idx >= current.length) {
        return null;
      }
      current = current[idx];
    } else if (typeof current === "object") {
      if (!Object.prototype.hasOwnProperty.call(current, segment)) {
        return null;
      }
      current = (current as Record<string, unknown>)[segment];
    } else {
      return null;
    }
  }
  if (current === null || current === undefined) {
    return "";
  }
  if (typeof current === "string" || typeof current === "number" || typeof current === "boolean") {
    return String(current);
  }
  return JSON.stringify(current);
}

const MAX_LIST_ITEMS = 100;

function splitSimList(raw: string, separator: string): string[] {
  const sep = separator || ",";
  return raw
    .split(sep)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function joinSimList(items: string[], separator: string): string {
  const sep = separator || ",";
  return items.join(sep === "," ? ", " : sep).slice(0, 2000);
}

function simListItemMatches(entry: string, target: string, caseSensitive: boolean): boolean {
  return caseSensitive ? entry === target : entry.toLowerCase() === target.toLowerCase();
}

function simValueType(value: SimValue): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "decimal";
  return "text";
}

function asNumber(value: SimValue | undefined): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** The bot calculates with exact decimals: hides the noise of binary ones, as in 0.1 + 0.2. */
function exactDecimal(value: number): number {
  return Number.isInteger(value) ? value : Number(value.toPrecision(15));
}

interface TimezoneDateTimeParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
  offset: string;
}

function timezoneDateTimeParts(timestamp: number, timezone: string): TimezoneDateTimeParts | null {
  const date = new Date(timestamp * 1000);
  if (!Number.isFinite(date.getTime()) || !timezone.trim()) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone.trim(),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      timeZoneName: "longOffset",
    }).formatToParts(date);
    const values = Object.fromEntries(
      parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
    );
    const offset = values.timeZoneName === "GMT" ? "Z" : values.timeZoneName?.replace("GMT", "");
    if (
      !values.year ||
      !values.month ||
      !values.day ||
      !values.hour ||
      !values.minute ||
      !values.second
    ) {
      return null;
    }
    if (offset !== "Z" && !/^[+-]\d{2}:\d{2}$/.test(offset ?? "")) return null;
    return {
      year: values.year,
      month: values.month,
      day: values.day,
      hour: values.hour,
      minute: values.minute,
      second: values.second,
      offset,
    };
  } catch {
    return null;
  }
}

function formatTimestampInTimezone(
  timestamp: number,
  timezone: string,
  format: "iso" | "date" | "time" | "date_time",
): SimValue {
  const values = timezoneDateTimeParts(timestamp, timezone);
  if (!values) return null;
  if (format === "iso") {
    return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}:${values.second}${values.offset}`;
  }
  if (format === "date") return `${values.year}-${values.month}-${values.day}`;
  if (format === "time") return `${values.hour}:${values.minute}:${values.second}${values.offset}`;
  return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}:${values.second} ${values.offset === "Z" ? "UTC" : `UTC${values.offset}`}`;
}

function timezoneDayBoundary(timestamp: number, timezone: string, end: boolean): number | null {
  const local = timezoneDateTimeParts(timestamp, timezone);
  if (!local) return null;
  const target =
    Date.UTC(
      Number(local.year),
      Number(local.month) - 1,
      Number(local.day),
      end ? 23 : 0,
      end ? 59 : 0,
      end ? 59 : 0,
    ) / 1000;
  let candidate = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const rendered = timezoneDateTimeParts(candidate, timezone);
    if (!rendered) return null;
    const renderedAsUtc =
      Date.UTC(
        Number(rendered.year),
        Number(rendered.month) - 1,
        Number(rendered.day),
        Number(rendered.hour),
        Number(rendered.minute),
        Number(rendered.second),
      ) / 1000;
    const correction = target - renderedAsUtc;
    if (correction === 0) return candidate;
    candidate += correction;
  }
  return null;
}

function isTruthy(value: SimValue | undefined): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0 && !Number.isNaN(value);
  }
  if (typeof value === "string") {
    return value.trim().length > 0 && value !== "false" && value !== "0";
  }
  return false;
}

function simulatedAccountAge(userId: string): number {
  try {
    const created = 1_420_070_400 + Number(BigInt(userId) >> 22n) / 1000;
    return Math.max(0, Math.floor(Date.now() / 1000) - created);
  } catch {
    return 0;
  }
}

function decodeNativeList(value: SimValue): unknown[] {
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function decodeNativeObject(value: SimValue): Record<string, unknown> {
  if (typeof value !== "string") return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function nativeIndex(value: SimValue): number {
  return Math.max(0, Math.trunc(asNumber(value)));
}

function encodeNative(value: unknown): string {
  return JSON.stringify(value);
}

function parseCsv(value: string): string[] {
  const values: string[] = [];
  let current = "";
  let quoted = false;
  let endedWithRecordBreak = false;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index] ?? "";
    if (character === '"' && quoted && value[index + 1] === '"') {
      current += '"';
      index += 1;
      endedWithRecordBreak = false;
    } else if (character === '"' && quoted) {
      quoted = false;
      endedWithRecordBreak = false;
    } else if (character === '"' && current.length === 0) {
      quoted = true;
      endedWithRecordBreak = false;
    } else if (character === "," && !quoted) {
      values.push(current);
      current = "";
      endedWithRecordBreak = false;
    } else if ((character === "\r" || character === "\n") && !quoted) {
      if (character === "\r" && value[index + 1] === "\n") index += 1;
      values.push(current);
      current = "";
      endedWithRecordBreak = true;
    } else {
      current += character;
      endedWithRecordBreak = false;
    }
  }

  if (!endedWithRecordBreak || current.length > 0 || values.length === 0) values.push(current);
  return values.slice(0, 100);
}

function stringifyCsv(values: string[]): string {
  return values
    .map((value) => (/[,"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value))
    .join(",");
}

function nativeItem(value: unknown): SimValue {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  return encodeNative(value);
}

/** What a block that replaces text returns: at most the longest text an embed shows. */
function replaced(text: string): string {
  return Array.from(text).slice(0, DISCORD_LIMITS.MAX_EMBED_DESCRIPTION_LEN).join("");
}

function base64Encode(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64Decode(value: string): string {
  try {
    const bytes = Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return "";
  }
}

function sha256(value: string): string {
  const constants = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bytes = new TextEncoder().encode(value);
  const padded = new Uint8Array((bytes.length + 9 + 63) & ~63);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  new DataView(padded.buffer).setUint32(padded.length - 4, bytes.length * 8);
  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const words = new Uint32Array(64);
  const rotateRight = (word: number, shift: number) => (word >>> shift) | (word << (32 - shift));

  for (let offset = 0; offset < padded.length; offset += 64) {
    const view = new DataView(padded.buffer, offset, 64);
    for (let index = 0; index < 16; index += 1) words[index] = view.getUint32(index * 4);
    for (let index = 16; index < 64; index += 1) {
      const first = words[index - 15]!;
      const second = words[index - 2]!;
      words[index] =
        (words[index - 16]! +
          (rotateRight(first, 7) ^ rotateRight(first, 18) ^ (first >>> 3)) +
          words[index - 7]! +
          (rotateRight(second, 17) ^ rotateRight(second, 19) ^ (second >>> 10))) >>>
        0;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let index = 0; index < 64; index += 1) {
      const first =
        (h! +
          (rotateRight(e!, 6) ^ rotateRight(e!, 11) ^ rotateRight(e!, 25)) +
          ((e! & f!) ^ (~e! & g!)) +
          constants[index]! +
          words[index]!) >>>
        0;
      const second =
        (rotateRight(a!, 2) ^ rotateRight(a!, 13) ^ rotateRight(a!, 22)) +
        ((a! & b!) ^ (a! & c!) ^ (b! & c!));
      [h, g, f, e, d, c, b, a] = [g, f, e, (d! + first) >>> 0, c, b, a, (first + second) >>> 0];
    }
    hash[0] = (hash[0]! + a!) >>> 0;
    hash[1] = (hash[1]! + b!) >>> 0;
    hash[2] = (hash[2]! + c!) >>> 0;
    hash[3] = (hash[3]! + d!) >>> 0;
    hash[4] = (hash[4]! + e!) >>> 0;
    hash[5] = (hash[5]! + f!) >>> 0;
    hash[6] = (hash[6]! + g!) >>> 0;
    hash[7] = (hash[7]! + h!) >>> 0;
  }
  return hash.map((word) => word.toString(16).padStart(8, "0")).join("");
}

function decodeNativeValue(value: SimValue): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

interface Choice {
  name: string;
  value: string;
}

/** The choices a list offers, or null when the value is no list. */
function suggestedItems(value: SimValue): Choice[] | null {
  const choice = (name: unknown, sent: unknown = name): Choice => ({
    name: Array.from(String(nativeItem(name) ?? "").trim())
      .slice(0, 100)
      .join(""),
    value: String(nativeItem(sent) ?? ""),
  });
  const decoded = decodeNativeValue(value);
  if (Array.isArray(decoded)) {
    return decoded.map((item: unknown) => {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const fields = item as Record<string, unknown>;
        return choice(fields.name, fields.value);
      }
      return choice(item);
    });
  }
  if (value === null) return [];
  return typeof value === "string" && !(decoded && typeof decoded === "object")
    ? value.split(",").map((item) => choice(item.trim()))
    : null;
}

/** The texts of a list, as the bot writes them, or null when the value is no list. */
function listedTexts(value: SimValue): string[] | null {
  const decoded = decodeNativeValue(value);
  if (Array.isArray(decoded)) {
    return decoded.map((item: unknown) => String(nativeItem(item) ?? ""));
  }
  if (value === null) return [];
  return typeof value === "string" && !(decoded && typeof decoded === "object")
    ? value.split(",")
    : null;
}

/** Whether Discord takes this value for an option of that kind. */
function fitsOption(kind: CommandOption["kind"] | null | undefined, value: string): boolean {
  switch (kind) {
    case "integer":
      return Number.isSafeInteger(Number(value)) && /^[+-]?\d+$/.test(value);
    case "number":
      return value.trim() !== "" && Math.abs(Number(value)) <= 2 ** 53;
    default:
      return value !== "" && Array.from(value).length <= 100;
  }
}

function readNativeJsonPath(value: unknown, path: string): unknown {
  let current = value;
  let rest = path.trim().replace(/^\$/, "");

  while (rest.length > 0) {
    if (rest.startsWith(".")) {
      rest = rest.slice(1);
      if (!rest) return undefined;
    }
    if (rest.startsWith("[")) {
      const end = rest.indexOf("]");
      const index = Number(rest.slice(1, end));
      if (end < 0 || !Number.isInteger(index) || index < 0 || !Array.isArray(current)) {
        return undefined;
      }
      if (index >= current.length) return undefined;
      current = current[index];
      rest = rest.slice(end + 1);
      continue;
    }

    const dot = rest.indexOf(".");
    const bracket = rest.indexOf("[");
    const end =
      [dot, bracket].filter((index) => index >= 0).sort((a, b) => a - b)[0] ?? rest.length;
    const key = rest.slice(0, end);
    if (!key || current === null || current === undefined) {
      return undefined;
    }
    if (Array.isArray(current)) {
      if (!/^\d+$/.test(key)) return undefined;
      const idx = Number(key);
      if (idx < 0 || idx >= current.length) return undefined;
      current = current[idx];
    } else if (typeof current === "object") {
      if (!Object.prototype.hasOwnProperty.call(current, key)) {
        return undefined;
      }
      current = (current as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
    rest = rest.slice(end);
  }

  return current;
}

function nativeText(value: unknown): string {
  return nativeItem(value)?.toString() ?? "";
}

/** Equality as the bot sees it: the number 5 and the text "5" read the same. */
function nativeEquals(left: unknown, right: unknown): boolean {
  const plain = (value: unknown) => ["string", "number", "boolean"].includes(typeof value);
  return plain(left) && plain(right)
    ? String(left) === String(right)
    : JSON.stringify(left) === JSON.stringify(right);
}

function getVar(state: SimState, scope: Scope, name: string): SimValue | undefined {
  if (scope === "local") return state.locals.get(name);
  return state.persistentVars.get(scope)?.get(name);
}

function hasVar(state: SimState, scope: Scope, name: string): boolean {
  if (scope === "local") return state.locals.has(name);
  return state.persistentVars.get(scope)?.has(name) ?? false;
}

/** Bytes a run may store for the work of one step. */
const BYTES_PER_WORK = 1_000;

function tooMuchWork(): string {
  return say(
    "This run does too much: its loops run too many blocks or its values get too big.",
    "Cette exécution en fait trop : ses boucles exécutent trop de blocs ou ses valeurs deviennent trop grandes.",
  );
}

/** The warnings of the member that a rendered text names. */
function warningsOf(state: SimState, member: string): readonly SimWarning[] {
  return state.warnings[warnedMember(member)] ?? [];
}

function setVar(state: SimState, scope: Scope, name: string, value: SimValue): void {
  if (typeof value === "string") {
    state.work += Math.floor(value.length / BYTES_PER_WORK);
  }
  if (scope === "local") {
    state.locals.set(name, value);
  } else {
    state.persistentVars.get(scope)?.set(name, value);
  }
  if (scope !== "local") {
    state.writes.set(`${scope}:${name}`, { scope, name, value });
  }
}

function deleteVar(state: SimState, scope: Scope, name: string): void {
  if (scope === "local") {
    state.locals.delete(name);
  } else {
    state.persistentVars.get(scope)?.delete(name);
  }
  state.writes.delete(`${scope}:${name}`);
}

function evalExpr(expr: Expr, input: SimulationInput, state: SimState): SimValue {
  switch (expr.type) {
    case "null":
      return null;
    case "empty_list":
      return encodeNative([]);
    case "empty_object":
      return encodeNative({});
    case "text":
      return renderSimText(expr.value, input, state);
    case "number":
      return expr.value;
    case "decimal":
      return Number(expr.value);
    case "boolean":
      return expr.value;
    case "variable":
      return getVar(state, expr.scope, expr.name) ?? "";
    case "variable_default":
      return getVar(state, expr.scope, expr.name) ?? evalExpr(expr.fallback, input, state);
    case "variable_keys": {
      if (expr.scope === "local") return encodeNative([]);
      return encodeNative(
        [...(state.persistentVars.get(expr.scope)?.keys() ?? [])]
          .filter((name) => name.startsWith(expr.prefix))
          .sort()
          .slice(0, 100),
      );
    }
    case "stored_variable": {
      const name = String(evalExpr(expr.name, input, state));
      return expr.scope === "local" ? "" : (getVar(state, expr.scope, name) ?? "");
    }
    case "score": {
      const scores = decodeNativeObject(getVar(state, expr.scope, expr.name) ?? "");
      return asNumber(scores[String(evalExpr(expr.participant, input, state))] as SimValue);
    }
    case "scoreboard": {
      const scores = decodeNativeObject(getVar(state, expr.scope, expr.name) ?? "");
      return encodeNative(
        Object.entries(scores)
          .map(([id, score]) => ({ id, score: asNumber(score as SimValue) }))
          .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
          .slice(0, expr.limit)
          .map((entry, index) => ({ ...entry, rank: index + 1 })),
      );
    }
    case "warning_count":
      return warningsOf(state, renderSimText(expr.member_id, input, state)).length;
    case "warnings":
      return encodeNative(
        warningsOf(state, renderSimText(expr.member_id, input, state)).map((warning) =>
          expr.format === "lines" ? warningLine(warning) : warningDetails(warning),
        ),
      );
    case "option":
      return input.options[expr.name] ?? "";
    case "selected":
      return input.selected ?? say("First option", "Première option");
    case "modal_field":
      return input.options[`modal.${expr.id}`] ?? say("Submitted text", "Texte envoyé");
    case "member_roles":
      return encodeNative(input.roleIds);
    case "message_attachment_urls":
      return encodeNative(input.messageAttachmentUrls ?? []);
    case "message_embeds":
      return encodeNative(input.messageEmbeds ?? []);
    case "target":
      switch (expr.field) {
        case "id":
          return "987654321098765432";
        case "mention":
          return "@TargetUser";
        case "name":
          return "TargetUser";
        case "content":
          return say("Target message", "Message ciblé");
        case "author_id":
          return "987654321098765432";
        case "author_mention":
          return "@TargetUser";
      }
    case "custom_event_payload": {
      const path = String(evalExpr(expr.path, input, state));
      const value = readNativeJsonPath(state.customEventPayload, path);
      if (value === undefined || value === null) return null;
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        return value;
      }
      return encodeNative(value);
    }
    case "created_task_id":
      return state.createdTaskId ?? "{created.task.id}";
    case "webhook_payload": {
      const path = String(evalExpr(expr.path, input, state)).trim();
      const json = parseSimWebhookJson(input);
      if (json !== undefined) {
        const value = !path || path === "$" ? json : readNativeJsonPath(json, path);
        if (value === undefined || value === null) return null;
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
          return value;
        }
        return encodeNative(value);
      }
      if ((!path || path === "$") && input.webhook?.body !== undefined) {
        return input.webhook.body;
      }
      return null;
    }
    case "webhook_header": {
      const name = String(evalExpr(expr.name, input, state)).trim();
      if (!name || isSensitiveHttpHeader(name)) return null;
      const header = Object.entries(input.webhook?.headers ?? {}).find(
        ([storedName]) => storedName.toLowerCase() === name.toLowerCase(),
      )?.[1];
      return header ?? null;
    }
    case "mention": {
      const raw = String(evalExpr(expr.id, input, state)).trim();
      const id = raw.replace(/^<(@!|@&|@|#)/, "").replace(/>$/, "");
      if (!/^\d{17,20}$/.test(id) || /^0+$/.test(id)) return "";
      switch (expr.kind) {
        case "channel":
          return `<#${id}>`;
        case "role":
          return `<@&${id}>`;
        case "user":
          return `<@${id}>`;
      }
    }
    case "message_link": {
      const ids = [expr.guild_id, expr.channel_id, expr.message_id].map((id) =>
        String(evalExpr(id, input, state)).trim(),
      );
      if (ids.some((id) => !/^\d{17,20}$/.test(id) || /^0+$/.test(id))) return "";
      return `https://discord.com/channels/${ids[0]}/${ids[1]}/${ids[2]}`;
    }
    case "is_discord_id": {
      const id = String(evalExpr(expr.value, input, state)).trim();
      return /^\d{17,20}$/.test(id) && !/^0+$/.test(id);
    }
    case "is_email": {
      const value = String(evalExpr(expr.value, input, state)).trim();
      return /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i.test(
        value,
      );
    }
    case "is_url": {
      const value = String(evalExpr(expr.value, input, state)).trim();
      return /^https?:\/\/[^\s/@]+(?::[0-9]+)?(?:[/?#]|$)/i.test(value);
    }
    case "random": {
      const min = Math.ceil(asNumber(evalExpr(expr.min, input, state)));
      const max = Math.floor(asNumber(evalExpr(expr.max, input, state)));
      if (max <= min) {
        return min;
      }
      return Math.floor((min + max) / 2);
    }
    case "generate_uuid":
      return crypto.randomUUID();
    case "math": {
      const left = asNumber(evalExpr(expr.left, input, state));
      const right = asNumber(evalExpr(expr.right, input, state));
      const whole = Number.isInteger(left) && Number.isInteger(right);
      switch (expr.op) {
        case "add":
          return exactDecimal(left + right);
        case "subtract":
          return exactDecimal(left - right);
        case "multiply":
          return exactDecimal(left * right);
        case "divide":
          if (right === 0) return 0;
          return whole ? Math.trunc(left / right) : exactDecimal(left / right);
        case "modulo":
          return right === 0 ? 0 : exactDecimal(left % right);
      }
    }
    case "number_unary": {
      const value = asNumber(evalExpr(expr.value, input, state));
      switch (expr.op) {
        case "abs":
          return Math.abs(value);
        case "round":
          return Math.round(value);
        case "floor":
          return Math.floor(value);
        case "ceil":
          return Math.ceil(value);
        case "sqrt":
          return value < 0 ? 0 : Math.sqrt(value);
        case "log":
          return value <= 0 ? 0 : Math.log(value);
      }
    }
    case "number_binary": {
      const left = asNumber(evalExpr(expr.left, input, state));
      const right = asNumber(evalExpr(expr.right, input, state));
      switch (expr.op) {
        case "power":
          return left ** right;
        case "min":
          return Math.min(left, right);
        case "max":
          return Math.max(left, right);
        case "percentage":
          return right === 0 ? 0 : (left * 100) / right;
        case "percent_of":
          return (left * right) / 100;
      }
    }
    case "clamp": {
      const value = asNumber(evalExpr(expr.value, input, state));
      const min = asNumber(evalExpr(expr.min, input, state));
      const max = asNumber(evalExpr(expr.max, input, state));
      return Math.min(Math.max(value, Math.min(min, max)), Math.max(min, max));
    }
    case "map_range": {
      const fromMin = asNumber(evalExpr(expr.from_min, input, state));
      const fromMax = asNumber(evalExpr(expr.from_max, input, state));
      if (fromMin === fromMax) return 0;
      const value = asNumber(evalExpr(expr.value, input, state));
      const toMin = asNumber(evalExpr(expr.to_min, input, state));
      const toMax = asNumber(evalExpr(expr.to_max, input, state));
      return toMin + ((value - fromMin) * (toMax - toMin)) / (fromMax - fromMin);
    }
    case "random_decimal": {
      const min = asNumber(evalExpr(expr.min, input, state));
      const max = asNumber(evalExpr(expr.max, input, state));
      return (min + max) / 2;
    }
    case "is_even":
      return Math.trunc(asNumber(evalExpr(expr.value, input, state))) % 2 === 0;
    case "is_odd":
      return Math.trunc(asNumber(evalExpr(expr.value, input, state))) % 2 !== 0;
    case "is_number":
      return !Number.isNaN(Number(evalExpr(expr.value, input, state)));
    case "between": {
      const value = asNumber(evalExpr(expr.value, input, state));
      const min = asNumber(evalExpr(expr.min, input, state));
      const max = asNumber(evalExpr(expr.max, input, state));
      return expr.inclusive
        ? value >= Math.min(min, max) && value <= Math.max(min, max)
        : value > Math.min(min, max) && value < Math.max(min, max);
    }
    case "compare": {
      const left = evalExpr(expr.left, input, state);
      const right = evalExpr(expr.right, input, state);
      const leftText = String(left).toLowerCase();
      const rightText = String(right).toLowerCase();
      if (expr.op === "contains") {
        return leftText.includes(rightText);
      }
      if (expr.op === "starts_with") {
        return leftText.startsWith(rightText);
      }
      if (expr.op === "ends_with") {
        return leftText.endsWith(rightText);
      }
      const numeric = (side: SimValue) =>
        side !== null && String(side).trim() !== "" && !Number.isNaN(Number(side));
      const bothNum = numeric(left) && numeric(right);
      if (
        (bothNum || typeof left === "number" || typeof right === "number") &&
        expr.op !== "equal" &&
        expr.op !== "not_equal"
      ) {
        const a = asNumber(left);
        const b = asNumber(right);
        switch (expr.op) {
          case "less":
            return a < b;
          case "less_or_equal":
            return a <= b;
          case "greater":
            return a > b;
          case "greater_or_equal":
            return a >= b;
        }
      }
      if (expr.op === "equal" || expr.op === "not_equal") {
        // IDs are too long for a JavaScript number, which would mix up close ones.
        const exact = bothNum && [left, right].every((side) => String(side).trim().length <= 15);
        const equal = exact ? asNumber(left) === asNumber(right) : String(left) === String(right);
        return equal === (expr.op === "equal");
      }
      return String(left) < String(right);
    }
    case "regex_matches": {
      try {
        return new RegExp(String(evalExpr(expr.pattern, input, state)), "u").test(
          String(evalExpr(expr.text, input, state)),
        );
      } catch {
        return false;
      }
    }
    case "regex_is_valid": {
      try {
        const pattern = String(evalExpr(expr.pattern, input, state)).replace(
          /\(\?P<([A-Za-z_]\w*)>/g,
          "(?<$1>",
        );
        new RegExp(pattern, "u");
        return true;
      } catch {
        return false;
      }
    }
    case "regex_find_first": {
      try {
        return (
          String(evalExpr(expr.text, input, state)).match(
            new RegExp(String(evalExpr(expr.pattern, input, state)), "u"),
          )?.[0] ?? ""
        );
      } catch {
        return "";
      }
    }
    case "regex_find_all": {
      try {
        return encodeNative(
          Array.from(
            String(evalExpr(expr.text, input, state)).matchAll(
              new RegExp(String(evalExpr(expr.pattern, input, state)), "gu"),
            ),
            (matched) => matched[0],
          ),
        );
      } catch {
        return encodeNative([]);
      }
    }
    case "regex_replace": {
      const source = String(evalExpr(expr.text, input, state));
      try {
        return replaced(
          source.replace(
            new RegExp(String(evalExpr(expr.pattern, input, state)), "gu"),
            String(evalExpr(expr.replacement, input, state)),
          ),
        );
      } catch {
        return replaced(source);
      }
    }
    case "regex_named_group": {
      try {
        const pattern = String(evalExpr(expr.pattern, input, state)).replace(
          /\(\?P<([A-Za-z_]\w*)>/g,
          "(?<$1>",
        );
        const group = String(evalExpr(expr.group, input, state));
        return (
          new RegExp(pattern, "u").exec(String(evalExpr(expr.text, input, state)))?.groups?.[
            group
          ] ?? ""
        );
      } catch {
        return "";
      }
    }
    case "and":
      return (
        isTruthy(evalExpr(expr.left, input, state)) && isTruthy(evalExpr(expr.right, input, state))
      );
    case "or":
      return (
        isTruthy(evalExpr(expr.left, input, state)) || isTruthy(evalExpr(expr.right, input, state))
      );
    case "xor":
      return (
        isTruthy(evalExpr(expr.left, input, state)) !== isTruthy(evalExpr(expr.right, input, state))
      );
    case "not":
      return !isTruthy(evalExpr(expr.value, input, state));
    case "has_role":
      return state.roles.has(expr.role_id.trim());
    case "has_any_role":
      return decodeNativeList(evalExpr(expr.roles, input, state)).some((role) =>
        state.roles.has(String(role)),
      );
    case "has_all_roles": {
      const roles = decodeNativeList(evalExpr(expr.roles, input, state)).map(String);
      return roles.length > 0 && roles.every((role) => state.roles.has(role));
    }
    case "has_permission":
      return hasSimulatedPermission(expr.permission, state.permissions);
    case "member_is_timed_out":
      return (input.memberTimeoutUntil ?? 0) > Math.floor(Date.now() / 1000);
    case "user_account_age":
      return simulatedAccountAge(input.userId);
    case "member_join_age":
      return Math.max(
        0,
        Math.floor(Date.now() / 1000) - (input.memberJoinedAt ?? Date.now() / 1000),
      );
    case "text_op": {
      const text = String(evalExpr(expr.value, input, state));
      switch (expr.op) {
        case "length":
          return Array.from(text).length;
        case "uppercase":
          return text.toUpperCase();
        case "lowercase":
          return text.toLowerCase();
        case "trim":
          return text.trim();
        case "capitalize":
          return text ? `${text[0]?.toUpperCase() ?? ""}${text.slice(1)}` : "";
        case "title_case":
          return text
            .replace(/\b\p{L}/gu, (letter) => letter.toUpperCase())
            .replace(/(\p{L})(\p{L}*)/gu, (_word, first, rest) => `${first}${rest.toLowerCase()}`);
        case "reverse":
          return Array.from(text).reverse().join("");
        case "url_encode":
          return encodeURIComponent(text);
        case "url_decode":
          try {
            return decodeURIComponent(text.replaceAll("+", " "));
          } catch {
            return text;
          }
        case "base64_encode":
          return base64Encode(text);
        case "base64_decode":
          return base64Decode(text);
        case "sha256":
          return sha256(text);
        case "escape_markdown":
          return text.replace(/[\\*_~`|>[\]]/g, "\\$&");
        case "escape_mentions":
          return text.replaceAll("@", "@\u200b");
        case "strip_mentions":
          return text
            .replaceAll("@everyone", "everyone")
            .replaceAll("@here", "here")
            .replaceAll("<@", "<@\u200B")
            .replaceAll("<#", "<#\u200B");
        case "strip_markdown":
          return text.replace(/[\\*_~`|>[\]]/g, "");
        case "sanitize_text":
          return Array.from(text)
            .filter(
              (character) => character === "\n" || character === "\t" || !/\p{Cc}/u.test(character),
            )
            .join("")
            .trim();
        case "truncate_discord_message":
          return Array.from(text).slice(0, 2000).join("");
        case "html_to_markdown":
          return htmlToMarkdown(text);
        case "markdown_to_html":
          return markdownToHtml(text);
        case "strip_html":
          return stripHtml(text);
        case "decode_html":
          return decodeHtml(text);
        case "escape_html":
          return escapeHtml(text);
      }
    }
    case "text_replace": {
      const source = String(evalExpr(expr.text, input, state));
      const from = String(evalExpr(expr.from, input, state));
      const to = String(evalExpr(expr.to, input, state));
      return replaced(from ? source.replaceAll(from, () => to) : source);
    }
    case "text_replace_first": {
      const source = String(evalExpr(expr.text, input, state));
      const from = String(evalExpr(expr.from, input, state));
      const to = String(evalExpr(expr.to, input, state));
      return replaced(from ? source.replace(from, () => to) : source);
    }
    case "text_replace_many":
      return replaced(
        replaceMany(
          String(evalExpr(expr.text, input, state)),
          expr.replacements.map(
            ({ from, to }) =>
              [String(evalExpr(from, input, state)), String(evalExpr(to, input, state))] as const,
          ),
        ),
      );
    case "text_encode":
      return encodeText(expr.base, String(evalExpr(expr.value, input, state)));
    case "text_decode":
      return decodeText(expr.base, String(evalExpr(expr.value, input, state)));
    case "number_base":
      return convertBase(
        String(evalExpr(expr.value, input, state)),
        Math.trunc(asNumber(evalExpr(expr.from, input, state))),
        Math.trunc(asNumber(evalExpr(expr.to, input, state))),
      );
    case "text_substring": {
      const text = Array.from(String(evalExpr(expr.text, input, state)));
      const start = Math.max(0, Math.trunc(asNumber(evalExpr(expr.start, input, state))));
      const length = Math.max(0, Math.trunc(asNumber(evalExpr(expr.length, input, state))));
      return text.slice(start, start + length).join("");
    }
    case "text_char_at": {
      const text = Array.from(String(evalExpr(expr.text, input, state)));
      return text[Math.max(0, Math.trunc(asNumber(evalExpr(expr.index, input, state))))] ?? "";
    }
    case "text_index_of":
      return String(evalExpr(expr.text, input, state)).indexOf(
        String(evalExpr(expr.search, input, state)),
      );
    case "text_truncate": {
      const text = Array.from(String(evalExpr(expr.text, input, state)));
      const length = Math.max(0, Math.trunc(asNumber(evalExpr(expr.length, input, state))));
      if (text.length <= length) return text.join("");
      const suffix = expr.suffix ?? "";
      return `${text.slice(0, Math.max(0, length - Array.from(suffix).length)).join("")}${suffix}`;
    }
    case "text_pad": {
      const text = String(evalExpr(expr.text, input, state));
      const length = Math.max(0, Math.trunc(asNumber(evalExpr(expr.length, input, state))));
      const fill = String(evalExpr(expr.fill, input, state)) || " ";
      return expr.end ? text.padEnd(length, fill) : text.padStart(length, fill);
    }
    case "text_repeat":
      return String(evalExpr(expr.text, input, state))
        .repeat(
          Math.max(0, Math.min(2000, Math.trunc(asNumber(evalExpr(expr.count, input, state))))),
        )
        .slice(0, 2000);
    case "parse_number": {
      const value = Number(evalExpr(expr.value, input, state));
      return expr.integer ? Math.trunc(value) : value;
    }
    case "format_number": {
      const value = asNumber(evalExpr(expr.value, input, state));
      const decimals = Math.max(
        0,
        Math.min(6, Math.trunc(asNumber(evalExpr(expr.decimals, input, state)))),
      );
      return new Intl.NumberFormat("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
        useGrouping: true,
      }).format(value);
    }
    case "parse_boolean":
      return ["true", "yes", "1", "on"].includes(
        String(evalExpr(expr.value, input, state))
          .trim()
          .toLowerCase(),
      );
    case "split_text":
      return encodeNative(String(evalExpr(expr.text, input, state)).split(expr.separator || ","));
    case "join_list":
      return decodeNativeList(evalExpr(expr.list, input, state))
        .map(nativeText)
        .join(expr.separator || ",");
    case "csv_parse":
      return encodeNative(parseCsv(String(evalExpr(expr.value, input, state))));
    case "csv_stringify":
      return stringifyCsv(decodeNativeList(evalExpr(expr.list, input, state)).map(nativeText));
    case "list_first":
      return nativeItem(decodeNativeList(evalExpr(expr.list, input, state))[0]);
    case "list_last": {
      const list = decodeNativeList(evalExpr(expr.list, input, state));
      return nativeItem(list.at(-1));
    }
    case "list_slice": {
      const list = decodeNativeList(evalExpr(expr.list, input, state));
      const start = nativeIndex(evalExpr(expr.start, input, state));
      const length = nativeIndex(evalExpr(expr.length, input, state));
      return encodeNative(list.slice(start, start + length));
    }
    case "list_reverse":
      return encodeNative([...decodeNativeList(evalExpr(expr.list, input, state))].reverse());
    case "list_sort":
      return encodeNative(
        [...decodeNativeList(evalExpr(expr.list, input, state))].sort((a, b) =>
          nativeText(a).localeCompare(nativeText(b)),
        ),
      );
    case "list_shuffle":
      return encodeNative([...decodeNativeList(evalExpr(expr.list, input, state))].reverse());
    case "list_unique":
      return encodeNative(
        decodeNativeList(evalExpr(expr.list, input, state)).filter(
          (value, index, list) =>
            list.findIndex((candidate) => nativeEquals(candidate, value)) === index,
        ),
      );
    case "list_filter_empty":
      return encodeNative(
        decodeNativeList(evalExpr(expr.list, input, state)).filter(
          (value) => value !== null && nativeText(value).trim().length > 0,
        ),
      );
    case "list_length_native":
      return decodeNativeList(evalExpr(expr.list, input, state)).length;
    case "list_contains_value":
      return decodeNativeList(evalExpr(expr.list, input, state)).some((value) =>
        nativeEquals(value, evalExpr(expr.item, input, state)),
      );
    case "list_count_value": {
      const item = evalExpr(expr.item, input, state);
      return decodeNativeList(evalExpr(expr.list, input, state)).filter((value) =>
        nativeEquals(value, item),
      ).length;
    }
    case "list_index_of":
      return decodeNativeList(evalExpr(expr.list, input, state)).findIndex((value) =>
        nativeEquals(value, evalExpr(expr.item, input, state)),
      );
    case "list_set": {
      const list = [...decodeNativeList(evalExpr(expr.list, input, state))];
      const index = nativeIndex(evalExpr(expr.index, input, state));
      if (index < list.length) list[index] = evalExpr(expr.item, input, state);
      return encodeNative(list);
    }
    case "list_append_native": {
      const list = [...decodeNativeList(evalExpr(expr.list, input, state))];
      list.push(evalExpr(expr.item, input, state));
      return encodeNative(list);
    }
    case "list_concat":
      return encodeNative([
        ...decodeNativeList(evalExpr(expr.left, input, state)),
        ...decodeNativeList(evalExpr(expr.right, input, state)),
      ]);
    case "list_remove_value": {
      const item = evalExpr(expr.item, input, state);
      return encodeNative(
        decodeNativeList(evalExpr(expr.list, input, state)).filter(
          (value) => !nativeEquals(value, item),
        ),
      );
    }
    case "list_remove_at": {
      const list = [...decodeNativeList(evalExpr(expr.list, input, state))];
      const index = nativeIndex(evalExpr(expr.index, input, state));
      if (index < list.length) list.splice(index, 1);
      return encodeNative(list);
    }
    case "xml_parse":
      return encodeNative(parseXml(String(evalExpr(expr.value, input, state))));
    case "xml_stringify":
      return stringifyXml(decodeNativeValue(evalExpr(expr.value, input, state)));
    case "rss_parse":
      return encodeNative(parseFeed(String(evalExpr(expr.value, input, state))));
    case "rss_field":
      return nativeItem(readNativeJsonPath(state.customEventPayload, expr.path));
    case "json_parse": {
      try {
        return encodeNative(JSON.parse(String(evalExpr(expr.value, input, state))));
      } catch {
        return "";
      }
    }
    case "json_stringify":
      return String(evalExpr(expr.value, input, state));
    case "json_path":
      return nativeItem(
        readNativeJsonPath(
          decodeNativeValue(evalExpr(expr.value, input, state)),
          String(evalExpr(expr.path, input, state)),
        ),
      );
    case "object_create":
      return encodeNative({
        [String(evalExpr(expr.key, input, state))]: evalExpr(expr.value, input, state),
      });
    case "object_get":
      return nativeItem(
        decodeNativeObject(evalExpr(expr.object, input, state))[
          String(evalExpr(expr.key, input, state))
        ],
      );
    case "object_has_key":
      return Object.prototype.hasOwnProperty.call(
        decodeNativeObject(evalExpr(expr.object, input, state)),
        String(evalExpr(expr.key, input, state)),
      );
    case "object_set":
      return encodeNative({
        ...decodeNativeObject(evalExpr(expr.object, input, state)),
        [String(evalExpr(expr.key, input, state))]: evalExpr(expr.value, input, state),
      });
    case "object_remove": {
      const object = { ...decodeNativeObject(evalExpr(expr.object, input, state)) };
      delete object[String(evalExpr(expr.key, input, state))];
      return encodeNative(object);
    }
    case "object_keys":
      return encodeNative(
        Object.keys(decodeNativeObject(evalExpr(expr.object, input, state))).sort(),
      );
    case "object_values":
      return encodeNative(
        Object.entries(decodeNativeObject(evalExpr(expr.object, input, state)))
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([, value]) => value),
      );
    case "object_entries":
      return encodeNative(
        Object.entries(decodeNativeObject(evalExpr(expr.object, input, state)))
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, value]) => ({ key, value })),
      );
    case "object_merge":
      return encodeNative({
        ...decodeNativeObject(evalExpr(expr.left, input, state)),
        ...decodeNativeObject(evalExpr(expr.right, input, state)),
      });
    case "random_choice": {
      const choices = renderSimText(expr.items, input, state)
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      return choices[0] ?? "";
    }
    case "random_choice_weighted": {
      const items = decodeNativeList(evalExpr(expr.items, input, state));
      const weights = decodeNativeList(evalExpr(expr.weights, input, state));
      for (let index = 0; index < Math.min(items.length, weights.length); index += 1) {
        if (Number.isInteger(weights[index]) && Number(weights[index]) > 0) {
          return nativeItem(items[index]);
        }
      }
      return null;
    }
    case "discord_timestamp": {
      const offset = Math.trunc(asNumber(evalExpr(expr.offset_seconds, input, state)));
      const nowSec = Math.floor(Date.now() / 1000);
      const unix = nowSec + Math.max(-31_536_000_000, Math.min(31_536_000_000, offset));
      const codes: Record<typeof expr.style, string> = {
        relative: "R",
        short_time: "t",
        long_time: "T",
        short_date: "d",
        long_date: "D",
        short_date_time: "f",
        long_date_time: "F",
      };
      return `<t:${unix}:${codes[expr.style]}>`;
    }
    case "date_now":
      return Math.floor(Date.now() / 1000);
    case "date_parse_iso": {
      const text = String(evalExpr(expr.value, input, state)).trim();
      const millis = Date.parse(text.length === 10 ? `${text}T00:00:00Z` : text);
      return Number.isNaN(millis) ? 0 : Math.floor(millis / 1000);
    }
    case "date_from_parts": {
      const year = asNumber(evalExpr(expr.year, input, state));
      const month = asNumber(evalExpr(expr.month, input, state));
      const day = asNumber(evalExpr(expr.day, input, state));
      const hour = asNumber(evalExpr(expr.hour, input, state));
      const minute = asNumber(evalExpr(expr.minute, input, state));
      const second = asNumber(evalExpr(expr.second, input, state));
      if (![year, month, day, hour, minute, second].every(Number.isInteger)) return null;
      const millis = Date.UTC(year, month - 1, day, hour, minute, second);
      const date = new Date(millis);
      if (
        Number.isNaN(millis) ||
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day ||
        date.getUTCHours() !== hour ||
        date.getUTCMinutes() !== minute ||
        date.getUTCSeconds() !== second
      ) {
        return null;
      }
      return Math.floor(millis / 1000);
    }
    case "date_from_parts_timezone": {
      const year = asNumber(evalExpr(expr.year, input, state));
      const month = asNumber(evalExpr(expr.month, input, state));
      const day = asNumber(evalExpr(expr.day, input, state));
      const hour = asNumber(evalExpr(expr.hour, input, state));
      const minute = asNumber(evalExpr(expr.minute, input, state));
      const second = asNumber(evalExpr(expr.second, input, state));
      const timezone = String(evalExpr(expr.timezone, input, state));
      if (![year, month, day, hour, minute, second].every(Number.isInteger)) return null;
      const target = Date.UTC(year, month - 1, day, hour, minute, second) / 1000;
      let candidate = target;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const local = timezoneDateTimeParts(candidate, timezone);
        if (!local) return null;
        const localAsUtc =
          Date.UTC(
            Number(local.year),
            Number(local.month) - 1,
            Number(local.day),
            Number(local.hour),
            Number(local.minute),
            Number(local.second),
          ) / 1000;
        const correction = target - localAsUtc;
        if (correction === 0) return candidate;
        candidate += correction;
      }
      return null;
    }
    case "date_add": {
      const timestamp = Math.trunc(asNumber(evalExpr(expr.timestamp, input, state)));
      const amount = Math.trunc(asNumber(evalExpr(expr.amount, input, state)));
      const seconds = { seconds: 1, minutes: 60, hours: 3600, days: 86400 }[expr.unit];
      return timestamp + amount * seconds;
    }
    case "date_difference": {
      const from = Math.trunc(asNumber(evalExpr(expr.from, input, state)));
      const to = Math.trunc(asNumber(evalExpr(expr.to, input, state)));
      const seconds = { seconds: 1, minutes: 60, hours: 3600, days: 86400 }[expr.unit];
      return Math.trunc((to - from) / seconds);
    }
    case "date_part": {
      const date = new Date(Math.trunc(asNumber(evalExpr(expr.timestamp, input, state))) * 1000);
      switch (expr.part) {
        case "day":
          return date.getUTCDate();
        case "month":
          return date.getUTCMonth() + 1;
        case "year":
          return date.getUTCFullYear();
        case "hour":
          return date.getUTCHours();
        case "minute":
          return date.getUTCMinutes();
        case "weekday":
          return ((date.getUTCDay() + 6) % 7) + 1;
      }
    }
    case "date_part_timezone": {
      const values = timezoneDateTimeParts(
        Math.trunc(asNumber(evalExpr(expr.timestamp, input, state))),
        String(evalExpr(expr.timezone, input, state)),
      );
      if (!values) return null;
      switch (expr.part) {
        case "day":
          return Number(values.day);
        case "month":
          return Number(values.month);
        case "year":
          return Number(values.year);
        case "hour":
          return Number(values.hour);
        case "minute":
          return Number(values.minute);
        case "weekday":
          return (
            ((new Date(
              Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)),
            ).getUTCDay() +
              6) %
              7) +
            1
          );
      }
    }
    case "date_format": {
      const date = new Date(Math.trunc(asNumber(evalExpr(expr.timestamp, input, state))) * 1000);
      const pad = (value: number) => String(value).padStart(2, "0");
      const y = date.getUTCFullYear();
      const m = pad(date.getUTCMonth() + 1);
      const d = pad(date.getUTCDate());
      const h = pad(date.getUTCHours());
      const min = pad(date.getUTCMinutes());
      const sec = pad(date.getUTCSeconds());
      if (expr.format === "iso") return `${y}-${m}-${d}T${h}:${min}:${sec}Z`;
      if (expr.format === "date") return `${y}-${m}-${d}`;
      if (expr.format === "time") return `${h}:${min}:${sec}Z`;
      return `${y}-${m}-${d} ${h}:${min}:${sec} UTC`;
    }
    case "date_format_offset": {
      const timestamp = Math.trunc(asNumber(evalExpr(expr.timestamp, input, state)));
      const offsetMinutes = Math.trunc(asNumber(evalExpr(expr.offset_minutes, input, state)));
      if (offsetMinutes < -840 || offsetMinutes > 840) return null;
      const date = new Date((timestamp + offsetMinutes * 60) * 1000);
      const pad = (value: number) => String(value).padStart(2, "0");
      const y = date.getUTCFullYear();
      const m = pad(date.getUTCMonth() + 1);
      const d = pad(date.getUTCDate());
      const h = pad(date.getUTCHours());
      const min = pad(date.getUTCMinutes());
      const sec = pad(date.getUTCSeconds());
      const sign = offsetMinutes < 0 ? "-" : "+";
      const absoluteOffset = Math.abs(offsetMinutes);
      const offset = `${sign}${pad(Math.floor(absoluteOffset / 60))}:${pad(absoluteOffset % 60)}`;
      if (expr.format === "iso")
        return `${y}-${m}-${d}T${h}:${min}:${sec}${offsetMinutes === 0 ? "Z" : offset}`;
      if (expr.format === "date") return `${y}-${m}-${d}`;
      if (expr.format === "time") return `${h}:${min}:${sec}${offsetMinutes === 0 ? "Z" : offset}`;
      return `${y}-${m}-${d} ${h}:${min}:${sec} ${offsetMinutes === 0 ? "UTC" : `UTC${offset}`}`;
    }
    case "date_format_timezone":
      return formatTimestampInTimezone(
        Math.trunc(asNumber(evalExpr(expr.timestamp, input, state))),
        String(evalExpr(expr.timezone, input, state)),
        expr.format,
      );
    case "date_boundary": {
      const date = new Date(Math.trunc(asNumber(evalExpr(expr.timestamp, input, state))) * 1000);
      return Math.floor(
        Date.UTC(
          date.getUTCFullYear(),
          date.getUTCMonth(),
          date.getUTCDate(),
          expr.end ? 23 : 0,
          expr.end ? 59 : 0,
          expr.end ? 59 : 0,
        ) / 1000,
      );
    }
    case "date_boundary_timezone":
      return timezoneDayBoundary(
        Math.trunc(asNumber(evalExpr(expr.timestamp, input, state))),
        String(evalExpr(expr.timezone, input, state)),
        expr.end,
      );
    case "discord_timestamp_at": {
      const unix = Math.trunc(asNumber(evalExpr(expr.timestamp, input, state)));
      const codes: Record<typeof expr.style, string> = {
        relative: "R",
        short_time: "t",
        long_time: "T",
        short_date: "d",
        long_date: "D",
        short_date_time: "f",
        long_date_time: "F",
      };
      return `<t:${unix}:${codes[expr.style]}>`;
    }
    case "ternary":
      return isTruthy(evalExpr(expr.condition, input, state))
        ? evalExpr(expr.when_true, input, state)
        : evalExpr(expr.when_false, input, state);
    case "var_exists":
      return hasVar(state, expr.scope, expr.name);
    case "is_empty":
      return String(evalExpr(expr.value, input, state)).trim().length === 0;
    case "is_defined":
      return evalExpr(expr.value, input, state) !== null;
    case "value_type":
      return simValueType(evalExpr(expr.value, input, state));
    case "value_length": {
      const value = evalExpr(expr.value, input, state);
      if (typeof value !== "string") return 0;
      try {
        const native = JSON.parse(value) as unknown;
        if (Array.isArray(native)) return native.length;
        if (native && typeof native === "object") return Object.keys(native).length;
        if (typeof native === "string") return Array.from(native).length;
      } catch {
        return Array.from(value).length;
      }
      return 0;
    }
    case "same_type":
      return (
        simValueType(evalExpr(expr.left, input, state)) ===
        simValueType(evalExpr(expr.right, input, state))
      );
    case "text_concat":
      return `${String(evalExpr(expr.left, input, state))}${String(evalExpr(expr.right, input, state))}`.slice(
        0,
        2000,
      );
    case "coalesce": {
      const primary = evalExpr(expr.value, input, state);
      return String(primary).trim().length === 0 ? evalExpr(expr.fallback, input, state) : primary;
    }
    case "list_length":
      return splitSimList(String(evalExpr(expr.list, input, state)), expr.separator).length;
    case "list_get": {
      const items = splitSimList(String(evalExpr(expr.list, input, state)), expr.separator);
      const idx = Math.trunc(asNumber(evalExpr(expr.index, input, state)));
      return idx >= 1 && idx <= items.length ? (items[idx - 1] ?? "") : "";
    }
    case "list_contains": {
      const items = splitSimList(String(evalExpr(expr.list, input, state)), expr.separator);
      const target = String(evalExpr(expr.item, input, state)).trim();
      return (
        target.length > 0 &&
        items.some((entry) => simListItemMatches(entry, target, expr.case_sensitive))
      );
    }
    case "list_append": {
      const items = splitSimList(String(evalExpr(expr.list, input, state)), expr.separator);
      const item = String(evalExpr(expr.item, input, state)).trim();
      if (
        item.length > 0 &&
        items.length < MAX_LIST_ITEMS &&
        (!expr.unique || !items.includes(item))
      ) {
        items.push(item);
      }
      return joinSimList(items, expr.separator);
    }
    case "list_remove": {
      const items = splitSimList(String(evalExpr(expr.list, input, state)), expr.separator);
      const target = String(evalExpr(expr.item, input, state)).trim();
      const remaining = target
        ? items.filter((entry) => !simListItemMatches(entry, target, expr.case_sensitive))
        : items;
      return joinSimList(remaining, expr.separator);
    }
  }
}

export function renderSimText(template: string, input: SimulationInput, state: SimState): string {
  return template.replace(/\{([^{}]+)\}/g, (full, rawKey: string) => {
    const key = rawKey.trim();
    switch (key) {
      case "user":
      case "user.mention":
        return `@${input.userName || "SampleUser"}`;
      case "user.name":
        return input.userName || "SampleUser";
      case "user.tag":
        return input.userTag || input.userName || "SampleUser";
      case "user.id":
        return input.userId || "123456789012345678";
      case "user.avatar":
        return input.userAvatar || "https://cdn.discordapp.com/embed/avatars/0.png";
      case "user.is_bot":
        return String(input.userIsBot ?? false);
      case "user.created_timestamp":
        return "1420070400";
      case "channel":
        return `#${input.channelName || "general"}`;
      case "channel.id":
        return input.channelId || "123456789012345679";
      case "channel.name":
        return input.channelName || "general";
      case "channel.type":
        return input.channelType ?? "GuildText";
      case "channel.topic":
        return input.channelTopic ?? "";
      case "channel.parent_id":
        return input.channelParentId ?? "";
      case "channel.nsfw":
        return String(input.channelIsNsfw ?? false);
      case "message.author":
        return `@${(input.messageAuthorName ?? input.userName) || "MessageAuthor"}`;
      case "message.author.id":
        return input.messageAuthorId ?? "987654321098765432";
      case "message.author.name":
        return input.messageAuthorName ?? "MessageAuthor";
      case "message.author.tag":
        return input.messageAuthorTag ?? input.messageAuthorName ?? "MessageAuthor";
      case "message.author.avatar":
        return input.messageAuthorAvatar ?? "https://cdn.discordapp.com/embed/avatars/1.png";
      case "created.channel":
        return state.createdChannelName
          ? `#${state.createdChannelName}`
          : state.createdChannelId
            ? `<#${state.createdChannelId}>`
            : full;
      case "created.channel.id":
        return state.createdChannelId ?? full;
      case "created.role":
        return state.createdRoleName
          ? `@${state.createdRoleName}`
          : state.createdRoleId
            ? `<@&${state.createdRoleId}>`
            : full;
      case "created.role.id":
        return state.createdRoleId ?? full;
      case "created.invite.code":
        return state.createdInviteCode ?? full;
      case "created.invite.url":
        return state.createdInviteCode ? `https://discord.gg/${state.createdInviteCode}` : full;
      case "created.event.id":
        return state.createdEventId ?? full;
      case "created.webhook.id":
        return state.createdWebhookId ?? full;
      case "audit.action":
        return "MemberBanAdd";
      case "audit.target_id":
        return "987654321012345678";
      case "audit.reason":
        return say("Violation of server rules", "Non-respect du règlement");
      case "stage.topic":
        return say("Community Town Hall", "Assemblée de la communauté");
      case "voice.previous_channel":
        return "#Lobby";
      case "voice.previous_channel_id":
        return "123456789012345685";
      case "expression.count":
        return "42";
      case "now.unix":
      case "event.timestamp":
        return String(Math.floor(Date.now() / 1000));
      case "cooldown.remaining":
        return String(state.cooldownRemaining ?? 0);
      case "cooldown.until":
        return `<t:${state.cooldownUntil ?? Math.floor(Date.now() / 1000)}:R>`;
      case "cooldown.until.unix":
        return String(state.cooldownUntil ?? Math.floor(Date.now() / 1000));
      case "http.status":
        return state.httpResponse ? String(state.httpResponse.status) : full;
      case "http.ok":
        return state.httpResponse ? String(state.httpResponse.ok) : full;
      case "http.body":
        return state.httpResponse ? state.httpResponse.body.slice(0, 1900) : full;
      case "error.message":
        return input.failedRun?.message ?? sampleFailure();
      case "error.trigger":
        return input.failedRun?.trigger ?? "/ban";
      case "webhook.name":
        return input.webhook?.name ?? "webhook";
      case "webhook.method":
        return input.webhook?.method ?? "POST";
      case "webhook.body":
        return (input.webhook?.body ?? "").slice(0, 1900);
      case "selected":
        return input.selected ?? say("First option", "Première option");
      case "server.id":
        return "111222333444555666";
      case "message.id":
        return "123456789012345678";
      case "message.content":
        return say("Sample message text", "Exemple de texte de message");
      case "message.jump_url":
        return "https://discord.com/channels/111222333444555666/123456789012345679/123456789012345678";
      case "emoji":
      case "reaction.emoji":
        return input.reactionEmoji ?? "🎉";
      case "reaction.emoji.name":
        return input.reactionEmojiName ?? input.reactionEmoji ?? "🎉";
      case "reaction.emoji.id":
        return input.reactionEmojiId ?? full;
      case "thread.name":
        return say("Discussion", "Discussion");
      case "invite.code":
        return "abc123";
      case "event.id":
        return "123456789012345683";
      case "event.name":
        return say("Community Event", "Événement de la communauté");
      case "event.description":
        return say("Live server event", "Événement en direct sur le serveur");
      case "role":
        return "@Moderators";
      case "role.id":
        return "123456789012345681";
      case "role.name":
        return say("Moderators", "Modérateurs");
      case "poll.answer_id":
        return "1";
      default:
        if (key.startsWith("option.")) {
          return input.options[key.slice(7)] ?? "";
        }
        if (key.startsWith("modal.")) {
          return input.options[key] ?? say("Submitted text", "Texte envoyé");
        }
        if (key.startsWith("http.json.") && state.httpResponse) {
          const path = key.slice("http.json.".length);
          const resolved = lookupSimJsonPath(state.httpResponse.json, path);
          return resolved === null ? "" : resolved.slice(0, 1900);
        }
        if (key.startsWith("http.header.") && state.httpResponse) {
          const name = key.slice("http.header.".length);
          if (!/^[A-Za-z0-9-]+$/.test(name) || isSensitiveHttpHeader(name)) return "";
          const header = Object.entries(state.httpResponse.headers ?? {}).find(
            ([storedName]) => storedName.toLowerCase() === name.toLowerCase(),
          )?.[1];
          return header?.slice(0, 1900) ?? "";
        }
        if (key.startsWith("webhook.json.")) {
          const path = key.slice("webhook.json.".length);
          const json = parseSimWebhookJson(input);
          const resolved = lookupSimJsonPath(json, path);
          return resolved === null ? "" : resolved.slice(0, 1900);
        }
        if (key.startsWith("webhook.header.")) {
          const name = key.slice("webhook.header.".length);
          if (!/^[A-Za-z0-9-]+$/.test(name) || isSensitiveHttpHeader(name)) return "";
          const header = Object.entries(input.webhook?.headers ?? {}).find(
            ([storedName]) => storedName.toLowerCase() === name.toLowerCase(),
          )?.[1];
          return header?.slice(0, 1900) ?? "";
        }
        if (key.startsWith("webhook.query.")) {
          const name = key.slice("webhook.query.".length);
          return (input.webhook?.query?.[name] ?? "").slice(0, 1900);
        }
        if (key.startsWith("bot:")) {
          return String(getVar(state, "bot", key.slice(4)) ?? "");
        }
        if (key.startsWith("var:")) {
          return String(getVar(state, "local", key.slice(4)) ?? "");
        }
        if (key.startsWith("member:")) {
          return String(getVar(state, "member", key.slice(7)) ?? "");
        }
        if (key.startsWith("server:")) {
          return String(getVar(state, "server", key.slice(7)) ?? "");
        }
        return full;
    }
  });
}

function parseSimWebhookJson(input: SimulationInput): unknown {
  if (input.webhook?.json !== undefined) {
    return input.webhook.json;
  }
  const body = input.webhook?.body?.trim();
  if (!body) return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function isSensitiveHttpHeader(name: string): boolean {
  return ["authorization", "proxy-authorization", "cookie", "set-cookie"].includes(
    name.toLowerCase(),
  );
}

function parseSimHttpQuery(
  raw: string,
  input: SimulationInput,
  state: SimState,
): [string, string][] | string {
  const query: [string, string][] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (query.length >= 20)
      return say(
        "At most 20 HTTP query parameters are allowed.",
        "20 paramètres d'URL HTTP au maximum sont autorisés.",
      );
    const separator = trimmed.indexOf("=");
    if (separator < 1)
      return say(
        'HTTP query parameter "{trimmed}" must use name=value format.',
        "Le paramètre d'URL HTTP « {trimmed} » doit être au format nom=valeur.",
        { trimmed },
      );
    const name = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    if (!name || name.length > 128 || /[\s\p{Cc}&=]/u.test(name)) {
      return say(
        'HTTP query parameter name "{name}" is invalid.',
        "Le nom de paramètre d'URL HTTP « {name} » est invalide.",
        { name },
      );
    }
    const rendered = renderSimText(value, input, state);
    if (rendered.length > 256 || /[\p{Cc}]/u.test(rendered)) {
      return say(
        'HTTP query parameter "{name}" has an invalid value.',
        "Le paramètre d'URL HTTP « {name} » a une valeur invalide.",
        { name },
      );
    }
    query.push([name, rendered]);
  }
  return query;
}

function appendSimQuery(url: string, query: readonly [string, string][]): string {
  if (query.length === 0) return url;
  const encoded = new URLSearchParams(Array.from(query)).toString();
  return `${url}${url.includes("?") ? "&" : "?"}${encoded}`;
}

function renderEmbeds(
  embeds: Embed[] | undefined,
  input: SimulationInput,
  state: SimState,
): Embed[] | undefined {
  if (!embeds || embeds.length === 0) {
    return undefined;
  }
  const rendered = embeds.map((embed) => ({
    ...embed,
    ...(embed.title ? { title: renderSimText(embed.title, input, state) } : {}),
    ...(embed.description ? { description: renderSimText(embed.description, input, state) } : {}),
    ...(embed.author
      ? { author: { ...embed.author, name: renderSimText(embed.author.name, input, state) } }
      : {}),
    ...(embed.footer
      ? { footer: { ...embed.footer, text: renderSimText(embed.footer.text, input, state) } }
      : {}),
    fields: embed.fields.map((field) => ({
      ...field,
      name: renderSimText(field.name, input, state),
      value: renderSimText(field.value, input, state),
    })),
  }));
  return input.watermark ? applyWatermark(rendered, input.watermark.iconUrl) : rendered;
}

/** A value as it reads in a message. */
function simValueText(value: SimValue): string {
  return value === null ? "" : typeof value === "boolean" ? (value ? "yes" : "no") : String(value);
}

function renderAttachment(
  { filename, content, canvas: use }: AttachmentSpec,
  program: Program,
  input: SimulationInput,
  state: SimState,
): PreviewAttachment {
  const canvas = program.canvases?.find(({ id }) => id === use?.id);
  if (!use || !canvas) {
    return { filename, content: renderSimText(content, input, state) };
  }
  const values = canvas.args.map(({ name, default: fallback }) => [
    name,
    use.args[name]
      ? simValueText(evalExpr(use.args[name], input, state))
      : renderSimText(fallback, input, state),
  ]);
  return {
    filename,
    content,
    image: { canvas: drawCanvas(canvas, Object.fromEntries(values)), inEmbed: use.in_embed },
  };
}

/** An image as it is sent, or nothing when its variables left its URL empty. */
function renderImage(image: ImageSpec, input: SimulationInput, state: SimState): ImageSpec[] {
  const url = renderSimText(image.url, input, state).trim();
  if (!url) {
    return [];
  }
  return [
    {
      ...image,
      url,
      ...(image.description ? { description: renderSimText(image.description, input, state) } : {}),
    },
  ];
}

function renderButton(button: ButtonSpec, input: SimulationInput, state: SimState): ButtonSpec {
  return {
    ...button,
    ...(button.label ? { label: renderSimText(button.label, input, state) } : {}),
    ...(button.emoji ? { emoji: renderSimText(button.emoji, input, state) } : {}),
  };
}

/** A component as it is sent, without what variables left empty, as the runtime does. */
function renderComponent(
  component: ComponentRow,
  input: SimulationInput,
  state: SimState,
): ComponentRow[] {
  switch (component.type) {
    case "text": {
      const content = renderSimText(component.content, input, state);
      return content.trim() ? [{ type: "text", content }] : [];
    }
    case "section": {
      const content = renderSimText(component.content, input, state);
      const { accessory } = component;
      if (accessory.type === "button") {
        const button = renderButton(accessory.button, input, state);
        return [{ type: "section", content, accessory: { type: "button", button } }];
      }
      const [image] = renderImage(accessory.image, input, state);
      return image
        ? [{ type: "section", content, accessory: { type: "image", image } }]
        : [{ type: "text", content }];
    }
    case "gallery": {
      const images = component.images.flatMap((image) => renderImage(image, input, state));
      return images.length > 0 ? [{ type: "gallery", images }] : [];
    }
    case "separator":
      return [component];
    case "container": {
      const components = component.components.flatMap((child) =>
        renderComponent(child, input, state),
      );
      return components.length > 0 ? [{ ...component, components }] : [];
    }
    case "buttons":
      return [
        {
          type: "buttons",
          buttons: component.buttons.map((button) => renderButton(button, input, state)),
        },
      ];
    case "select_menu":
      return [
        {
          ...component,
          ...(component.placeholder
            ? { placeholder: renderSimText(component.placeholder, input, state) }
            : {}),
          options: component.options.map((option) => ({
            ...option,
            label: renderSimText(option.label, input, state),
            ...(option.description
              ? { description: renderSimText(option.description, input, state) }
              : {}),
            ...(option.emoji ? { emoji: renderSimText(option.emoji, input, state) } : {}),
          })),
        },
      ];
    case "entity_select_menu":
      return [component];
  }
}

/** The images of a layout, wherever they are. */
function imagesOf(component: ComponentRow): ImageSpec[] {
  switch (component.type) {
    case "section":
      return component.accessory.type === "image" ? [component.accessory.image] : [];
    case "gallery":
      return component.images;
    case "container":
      return component.components.flatMap(imagesOf);
    default:
      return [];
  }
}

/**
 * The components of a message as they are sent, with the mark of a Free bot when they make a
 * layout, or the reason why Discord would not get them.
 */
function renderComponents(
  components: ComponentRow[] | undefined,
  message: { content: string; files: number },
  input: SimulationInput,
  state: SimState,
): { components?: ComponentRow[]; error?: string } {
  if (!components || components.length === 0) {
    return {};
  }
  const rendered = components.flatMap((component) => renderComponent(component, input, state));
  if (!isLayout(components)) {
    return { components: rendered };
  }
  const broken = rendered
    .flatMap(imagesOf)
    .find(({ url }) => !/^https?:\/\//.test(url) && !url.includes("{"));
  if (broken) {
    return {
      error: say(
        '"{url}" is not the address of an image: it must start with http:// or https://',
        "« {url} » n'est pas l'adresse d'une image : elle doit commencer par http:// ou https://",
        { url: broken.url },
      ),
    };
  }
  if (rendered.length === 0 && message.files === 0 && !message.content.trim()) {
    return {
      error: say(
        "a message ended up empty after replacing placeholders",
        "un message est vide une fois les variables remplacées",
      ),
    };
  }
  return {
    components: input.watermark
      ? applyLayoutWatermark({ ...message, components: rendered })
      : rendered,
  };
}

function renderPoll(
  poll: PollSpec | undefined,
  input: SimulationInput,
  state: SimState,
): PollSpec | undefined {
  if (!poll) {
    return undefined;
  }
  return {
    ...poll,
    question: renderSimText(poll.question, input, state),
    answers: poll.answers.map((answer) => ({
      ...answer,
      text: renderSimText(answer.text, input, state),
      ...(answer.emoji ? { emoji: renderSimText(answer.emoji, input, state) } : {}),
    })),
  };
}

function renderModalInputs(
  inputs: ModalInputSpec[],
  input: SimulationInput,
  state: SimState,
): ModalInputSpec[] {
  return inputs.map((item) => ({
    ...item,
    label: renderSimText(item.label, input, state),
    ...(item.placeholder ? { placeholder: renderSimText(item.placeholder, input, state) } : {}),
  }));
}

/**
 * Evaluates a compiled handler step-by-step against simulated inputs, returning
 * both Discord message outputs and non-message API side effects.
 */
export function simulateHandler(
  program: Program,
  handlerIndex: number,
  input: SimulationInput,
  map?: ProgramMap | null,
  resumed?: Branch & { state: SimState },
): SimulationResult {
  const handler = program.handlers[handlerIndex];
  if (!handler) {
    return {
      trigger: say("Unknown trigger", "Déclencheur inconnu"),
      messages: [],
      actions: [],
      variableWrites: [],
      warnings: input.warnings ?? {},
      trace: [],
      error: say("No handler found at the selected index.", "Aucun déclencheur à l'indice choisi."),
    };
  }

  const trigger = triggerLabel(handler.trigger);
  const completed = handler.trigger.type === "autocomplete" ? handler.trigger : null;
  const suggestedKind =
    completed &&
    commandOptions(program.handlers, completed)?.find((option) => option.name === completed.option)
      ?.kind;
  const subflowsByName = new Map((program.subflows ?? []).map((item) => [item.name, item]));
  const subflowNodesByName = new Map(
    (program.subflows ?? []).map((item, idx) => [item.name, map?.subflows?.[idx]?.actions]),
  );
  const customEventHandlers = new Map<
    string,
    Array<{ actions: Statement[]; nodes?: StatementNode[] }>
  >();
  for (let index = 0; index < program.handlers.length; index += 1) {
    const item = program.handlers[index]!;
    if (item.trigger.type !== "custom_event") continue;
    const handlers = customEventHandlers.get(item.trigger.name) ?? [];
    handlers.push({ actions: item.actions, nodes: map?.handlers?.[index]?.actions });
    customEventHandlers.set(item.trigger.name, handlers);
  }
  const state: SimState = resumed?.state ?? {
    roles: new Set(input.roleIds),
    permissions: new Set(input.memberPermissions ?? []),
    locals: new Map(),
    persistentVars: new Map([
      ["bot", new Map()],
      ["guild", new Map()],
      ["channel", new Map()],
      ["member", new Map()],
      ["user", new Map()],
      ["message", new Map()],
      ["server", new Map()],
    ]),
    writes: new Map(),
    warnings: input.warnings ?? {},
    subflowDepth: 0,
    customEventDepth: 0,
    returning: false,
    stopped: false,
    suggestions: new Set(),
    httpRequests: 0,
    mutexSequence: 0,
    work: 0,
  };
  for (const [key, value] of resumed ? [] : Object.entries(input.variables)) {
    const separator = key.indexOf(":");
    const scope = key.slice(0, separator) as Scope;
    if (separator > 0 && scope !== "local" && state.persistentVars.has(scope)) {
      state.persistentVars.get(scope)?.set(key.slice(separator + 1), value);
    } else {
      state.locals.set(key, value);
    }
  }

  const messages: PreviewMessage[] = [];
  const actions: SimulatedAction[] = [];
  const trace: SimulatedTraceStep[] = [];
  let effectCount = 0;
  let waiting: WaitingRun | undefined;

  const trackEffect = (): boolean => {
    effectCount += 1;
    if (effectCount > MAX_SIMULATED_EFFECTS) {
      state.stopped = true;
      return false;
    }
    return true;
  };

  const pushTrace = (
    blockId: string | undefined,
    stepType: string,
    outcome: SimulatedTraceStep["outcome"],
    detail: string,
  ) => {
    trace.push({ ...(blockId ? { blockId } : {}), stepType, outcome, detail });
  };

  const runStatements = (statements: Statement[], nodes?: StatementNode[]): string | null => {
    for (let idx = 0; idx < statements.length; idx++) {
      const stmt = statements[idx]!;
      const node = nodes?.[idx];
      const blockId = node?.blockId;
      if (state.stopped || state.loopSignal) {
        return null;
      }
      state.work += 1;
      if (state.work > DISCORD_LIMITS.MAX_RUN_WORK) {
        pushTrace(blockId, stmt.type, "error", tooMuchWork());
        return tooMuchWork();
      }
      switch (stmt.type) {
        case "if": {
          const cond = isTruthy(evalExpr(stmt.condition, input, state));
          pushTrace(
            blockId,
            "if",
            cond ? "branch_then" : "branch_else",
            cond
              ? say("Condition true → then branch", "Condition vraie → branche « alors »")
              : say("Condition false → else branch", "Condition fausse → branche « sinon »"),
          );
          const branch = cond ? stmt.then : stmt.else;
          const branchNodes = cond ? node?.then : node?.else;
          const branchErr = runStatements(branch, branchNodes);
          if (branchErr) return branchErr;
          break;
        }
        case "assert": {
          const passed = isTruthy(evalExpr(stmt.condition, input, state));
          if (!passed) {
            const message =
              String(evalExpr(stmt.message, input, state)).trim() ||
              say("Assertion failed", "La vérification a échoué");
            pushTrace(blockId, stmt.type, "error", message);
            return message;
          }
          pushTrace(blockId, stmt.type, "ran", say("Assertion passed", "Vérification réussie"));
          break;
        }
        case "throw": {
          const message =
            String(evalExpr(stmt.message, input, state)).trim() ||
            say("Error thrown by flow", "Erreur levée par le flux");
          pushTrace(blockId, stmt.type, "error", message);
          return message;
        }
        case "try_catch": {
          const tryError = runStatements(stmt.try, node?.then);
          if (!tryError) {
            pushTrace(
              blockId,
              stmt.type,
              "ran",
              say("Protected actions completed", "Actions protégées terminées"),
            );
            break;
          }
          if (tryError === tooMuchWork()) return tryError;
          setVar(state, "local", stmt.error_var, tryError);
          pushTrace(
            blockId,
            stmt.type,
            "branch_else",
            say("Caught: {tryError}", "Erreur rattrapée : {tryError}", { tryError }),
          );
          const catchError = runStatements(stmt.catch, node?.else);
          if (catchError) return catchError;
          break;
        }
        case "switch": {
          const switchValue = evalExpr(stmt.value, input, state);
          const matchIndex = stmt.cases.findIndex((entry) =>
            nativeEquals(switchValue, evalExpr(entry.value, input, state)),
          );
          const branch = statementBranches(stmt, node)[
            matchIndex >= 0 ? matchIndex : stmt.cases.length
          ]!;
          pushTrace(
            blockId,
            "switch",
            matchIndex >= 0 ? "branch_then" : "branch_else",
            matchIndex >= 0
              ? say("Matched case {value}", "Cas {value} retenu", { value: matchIndex + 1 })
              : say("No case matched → default branch", "Aucun cas retenu → branche « autrement »"),
          );
          const branchErr = runStatements(branch.actions, branch.nodes);
          if (branchErr) return branchErr;
          break;
        }
        case "set_variable": {
          const val = evalExpr(stmt.value, input, state);
          setVar(state, stmt.scope, stmt.name, val);
          pushTrace(blockId, stmt.type, "ran", `${stmt.scope}:${stmt.name} = ${String(val)}`);
          break;
        }
        case "set_stored_variable": {
          const name = String(evalExpr(stmt.name, input, state));
          const val = evalExpr(stmt.value, input, state);
          setVar(state, stmt.scope, name, val);
          pushTrace(blockId, stmt.type, "ran", `${stmt.scope}:${name} = ${String(val)}`);
          break;
        }
        case "set_variable_ttl": {
          const val = evalExpr(stmt.value, input, state);
          const ttl = asNumber(evalExpr(stmt.ttl_seconds, input, state));
          setVar(state, stmt.scope, stmt.name, val);
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say(
              "{scope}:{stmtName} = {val} (expires in {ttl}s)",
              "{scope}:{stmtName} = {val} (expire dans {ttl} s)",
              { scope: stmt.scope, stmtName: stmt.name, val: String(val), ttl },
            ),
          );
          break;
        }
        case "change_variable": {
          const current = asNumber(getVar(state, stmt.scope, stmt.name));
          const delta = asNumber(evalExpr(stmt.by, input, state));
          const next = exactDecimal(current + delta);
          setVar(state, stmt.scope, stmt.name, next);
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            `${stmt.scope}:${stmt.name} ${delta >= 0 ? "+" : ""}${delta} → ${next}`,
          );
          break;
        }
        case "compare_and_set_variable": {
          const expected = evalExpr(stmt.expected, input, state);
          const matched = nativeEquals(getVar(state, stmt.scope, stmt.name), expected);
          if (matched) setVar(state, stmt.scope, stmt.name, evalExpr(stmt.value, input, state));
          setVar(state, "local", stmt.result_var, matched);
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            `${stmt.scope}:${stmt.name} ${matched ? "updated" : "unchanged"}`,
          );
          break;
        }
        case "delete_variable": {
          deleteVar(state, stmt.scope, stmt.name);
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("{scope}:{stmtName} deleted", "{scope}:{stmtName} supprimée", {
              scope: stmt.scope,
              stmtName: stmt.name,
            }),
          );
          break;
        }
        case "append_variable_list": {
          const list = decodeNativeList(getVar(state, stmt.scope, stmt.name) ?? "");
          const item = evalExpr(stmt.item, input, state);
          if (!stmt.unique || !list.some((entry) => nativeEquals(entry, item))) {
            list.push(item);
          }
          setVar(state, stmt.scope, stmt.name, encodeNative(list));
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("{scope}:{stmtName} list updated", "{scope}:{stmtName} : liste mise à jour", {
              scope: stmt.scope,
              stmtName: stmt.name,
            }),
          );
          break;
        }
        case "remove_variable_list": {
          const item = evalExpr(stmt.item, input, state);
          const list = decodeNativeList(getVar(state, stmt.scope, stmt.name) ?? "").filter(
            (entry) => !nativeEquals(entry, item),
          );
          setVar(state, stmt.scope, stmt.name, encodeNative(list));
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("{scope}:{stmtName} list updated", "{scope}:{stmtName} : liste mise à jour", {
              scope: stmt.scope,
              stmtName: stmt.name,
            }),
          );
          break;
        }
        case "set_variable_object_field": {
          const object = { ...decodeNativeObject(getVar(state, stmt.scope, stmt.name) ?? "") };
          object[String(evalExpr(stmt.key, input, state))] = evalExpr(stmt.value, input, state);
          setVar(state, stmt.scope, stmt.name, encodeNative(object));
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("{scope}:{stmtName} object updated", "{scope}:{stmtName} : objet mis à jour", {
              scope: stmt.scope,
              stmtName: stmt.name,
            }),
          );
          break;
        }
        case "transaction": {
          const locals = new Map(state.locals);
          const persistentVars = new Map(
            [...state.persistentVars].map(([scope, values]) => [scope, new Map(values)]),
          );
          const writes = new Map(state.writes);
          const warnings = state.warnings;
          const transactionError = runStatements(stmt.actions, node?.then);
          if (transactionError) {
            state.locals = locals;
            state.persistentVars = persistentVars;
            state.writes = writes;
            state.warnings = warnings;
            pushTrace(
              blockId,
              stmt.type,
              "error",
              say("Storage writes rolled back", "Changements de variables annulés"),
            );
            return transactionError;
          }
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say(
              "Storage writes will commit atomically",
              "Les changements de variables seront enregistrés d'un coup",
            ),
          );
          break;
        }
        case "acquire_mutex": {
          const key = `__mutex_${stmt.name}`;
          if (getVar(state, stmt.scope, key) !== undefined) {
            setVar(state, "local", stmt.result_var, null);
            pushTrace(
              blockId,
              stmt.type,
              "ran",
              say("{scope}:{stmtName} busy", "{scope}:{stmtName} déjà verrouillé", {
                scope: stmt.scope,
                stmtName: stmt.name,
              }),
            );
          } else {
            state.mutexSequence += 1;
            const token = `sim-mutex-${state.mutexSequence}`;
            setVar(state, stmt.scope, key, token);
            setVar(state, "local", stmt.result_var, token);
            pushTrace(
              blockId,
              stmt.type,
              "ran",
              say("{scope}:{stmtName} acquired", "{scope}:{stmtName} verrouillé", {
                scope: stmt.scope,
                stmtName: stmt.name,
              }),
            );
          }
          break;
        }
        case "release_mutex": {
          const key = `__mutex_${stmt.name}`;
          const token = evalExpr(stmt.token, input, state);
          if (token !== null && nativeEquals(getVar(state, stmt.scope, key), token)) {
            deleteVar(state, stmt.scope, key);
            pushTrace(
              blockId,
              stmt.type,
              "ran",
              say("{scope}:{stmtName} released", "{scope}:{stmtName} déverrouillé", {
                scope: stmt.scope,
                stmtName: stmt.name,
              }),
            );
          } else {
            pushTrace(
              blockId,
              stmt.type,
              "ran",
              say(
                "{scope}:{stmtName} was not released",
                "{scope}:{stmtName} n'a pas été déverrouillé",
                { scope: stmt.scope, stmtName: stmt.name },
              ),
            );
          }
          break;
        }
        case "warn_member": {
          const member = warnedMember(renderSimText(stmt.member_id, input, state));
          const added = withWarning(warningsOf(state, member), {
            moderatorId: member === input.userId ? "" : input.userId,
            reason: renderSimText(stmt.reason, input, state),
            createdAt: Math.floor(Date.now() / 1000),
          });
          if (typeof added === "string") {
            pushTrace(blockId, stmt.type, "error", added);
            return added;
          }
          state.warnings = { ...state.warnings, [member]: added };
          state.work += added.length;
          const summary = say(
            "Warned {member}: warning number {number}.",
            "{member} a reçu l'avertissement numéro {number}.",
            { member, number: added.at(-1)!.number },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "remove_warning": {
          const member = warnedMember(renderSimText(stmt.member_id, input, state));
          const number = asNumber(evalExpr(stmt.number, input, state));
          const before = warningsOf(state, member);
          const kept = before.filter((warning) => warning.number !== number);
          if (kept.length === before.length) {
            const missing = say(
              "The member has no warning number {number}.",
              "Le membre n'a pas d'avertissement numéro {number}.",
              { number: String(number) },
            );
            pushTrace(blockId, stmt.type, "error", missing);
            return missing;
          }
          state.warnings = { ...state.warnings, [member]: kept };
          const summary = say(
            "Erased warning number {number} of {member}.",
            "Avertissement numéro {number} de {member} effacé.",
            { number: String(number), member },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "clear_warnings": {
          const member = warnedMember(renderSimText(stmt.member_id, input, state));
          state.warnings = { ...state.warnings, [member]: [] };
          const summary = say(
            "Erased every warning of {member}.",
            "Tous les avertissements de {member} sont effacés.",
            { member },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "set_score": {
          const scores = { ...decodeNativeObject(getVar(state, stmt.scope, stmt.name) ?? "") };
          scores[String(evalExpr(stmt.participant, input, state))] = asNumber(
            evalExpr(stmt.score, input, state),
          );
          setVar(state, stmt.scope, stmt.name, encodeNative(scores));
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("{scope}:{stmtName} score set", "{scope}:{stmtName} : score réglé", {
              scope: stmt.scope,
              stmtName: stmt.name,
            }),
          );
          break;
        }
        case "change_score": {
          const scores = { ...decodeNativeObject(getVar(state, stmt.scope, stmt.name) ?? "") };
          const participant = String(evalExpr(stmt.participant, input, state));
          scores[participant] =
            asNumber(scores[participant] as SimValue) + asNumber(evalExpr(stmt.by, input, state));
          setVar(state, stmt.scope, stmt.name, encodeNative(scores));
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("{scope}:{stmtName} score changed", "{scope}:{stmtName} : score modifié", {
              scope: stmt.scope,
              stmtName: stmt.name,
            }),
          );
          break;
        }
        case "call_subflow": {
          const target = subflowsByName.get(stmt.name);
          if (!target) {
            pushTrace(
              blockId,
              stmt.type,
              "error",
              say('Unknown subflow "{stmtName}"', "Sous-flux « {stmtName} » inconnu", {
                stmtName: stmt.name,
              }),
            );
            return say('Unknown subflow "{stmtName}".', "Sous-flux « {stmtName} » inconnu.", {
              stmtName: stmt.name,
            });
          }
          if (state.subflowDepth >= MAX_SUBFLOW_DEPTH) {
            pushTrace(
              blockId,
              stmt.type,
              "error",
              say(
                "Subflow recursion limit ({max_subflow_depth})",
                "Limite d'imbrication des sous-flux ({max_subflow_depth})",
                { max_subflow_depth: MAX_SUBFLOW_DEPTH },
              ),
            );
            return say(
              "Subflow recursion exceeded {max_subflow_depth} levels.",
              "L'imbrication des sous-flux dépasse {max_subflow_depth} niveaux.",
              { max_subflow_depth: MAX_SUBFLOW_DEPTH },
            );
          }
          pushTrace(
            blockId,
            stmt.type,
            "subflow",
            say('Call subflow "{stmtName}"', "Sous-flux « {stmtName} » lancé", {
              stmtName: stmt.name,
            }),
          );
          state.subflowDepth += 1;
          const parameters = target.parameters ?? [];
          const callArguments = stmt.arguments ?? [];
          if (parameters.length !== callArguments.length) {
            pushTrace(
              blockId,
              stmt.type,
              "error",
              say(
                "Expected {parametersCount} argument(s), got {callArgumentsCount}",
                "{parametersCount} paramètre(s) attendu(s), {callArgumentsCount} reçu(s)",
                { parametersCount: parameters.length, callArgumentsCount: callArguments.length },
              ),
            );
            return say(
              'Helper "{stmtName}" expects {parametersCount} argument(s).',
              "Le sous-flux « {stmtName} » attend {parametersCount} paramètre(s).",
              { stmtName: stmt.name, parametersCount: parameters.length },
            );
          }
          const previous = parameters.map(
            (parameter) => [parameter, state.locals.get(parameter)] as const,
          );
          for (let index = 0; index < parameters.length; index += 1) {
            state.locals.set(parameters[index]!, evalExpr(callArguments[index]!, input, state));
          }
          const err = runStatements(target.actions, subflowNodesByName.get(stmt.name));
          for (const [parameter, value] of previous) {
            if (value === undefined) state.locals.delete(parameter);
            else state.locals.set(parameter, value);
          }
          state.subflowDepth -= 1;
          if (err) return err;
          if (state.returning) {
            if (state.returnValue !== undefined) state.locals.set("result", state.returnValue);
            state.returning = false;
            state.returnValue = undefined;
          }
          break;
        }
        case "rss_subscription": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = stmt.enabled
            ? say(
                "Simulated enabling RSS subscription to {url}",
                "Activation simulée de l'abonnement RSS à {url}",
                { url: stmt.url },
              )
            : say(
                "Simulated pausing RSS subscription to {url}",
                "Pause simulée de l'abonnement RSS à {url}",
                { url: stmt.url },
              );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "websub_publish":
        case "rss_read":
        case "emit_custom_event": {
          if (stmt.type !== "emit_custom_event") {
            if (state.httpRequests++ >= 3)
              return say(
                "At most 3 HTTP requests can run in a single trigger.",
                "Un déclencheur peut faire au plus 3 requêtes HTTP.",
              );
            if (!trackEffect())
              return say(
                "Reached simulated effect cap.",
                "Nombre maximum d'actions simulées atteint.",
              );
            const url = renderSimText(stmt.url, input, state);
            if (
              !url.startsWith("https://") ||
              (stmt.type === "websub_publish" &&
                !renderSimText(stmt.hub, input, state).startsWith("https://"))
            )
              return say("Expected HTTPS.", "Une adresse HTTPS est attendue.");
            const summary =
              stmt.type === "websub_publish"
                ? say(
                    "Simulated WebSub publication of {url}",
                    "Publication WebSub simulée de {url}",
                    { url },
                  )
                : say("Simulated RSS read of {url}", "Lecture RSS simulée de {url}", { url });
            actions.push({ type: stmt.type, summary });
            pushTrace(blockId, stmt.type, "ran", summary);
            if (stmt.type === "websub_publish") break;
          }
          const name = stmt.type === "rss_read" ? stmt.event_name : stmt.name;
          if (state.customEventDepth >= MAX_CUSTOM_EVENT_DEPTH) {
            pushTrace(
              blockId,
              stmt.type,
              "error",
              say(
                "Custom event recursion limit ({max_custom_event_depth})",
                "Limite d'imbrication des événements personnalisés ({max_custom_event_depth})",
                { max_custom_event_depth: MAX_CUSTOM_EVENT_DEPTH },
              ),
            );
            return say(
              "Custom event recursion exceeded {max_custom_event_depth} levels.",
              "L'imbrication des événements personnalisés dépasse {max_custom_event_depth} niveaux.",
              { max_custom_event_depth: MAX_CUSTOM_EVENT_DEPTH },
            );
          }
          const handlers = customEventHandlers.get(name);
          if (!handlers?.length) {
            pushTrace(
              blockId,
              stmt.type,
              "error",
              say(
                'Unknown custom event "{stmtName}"',
                "Événement personnalisé « {stmtName} » inconnu",
                { stmtName: name },
              ),
            );
            return say(
              'No custom event named "{stmtName}" is defined.',
              "Aucun événement personnalisé nommé « {stmtName} » n'est défini.",
              { stmtName: name },
            );
          }
          const previousPayload = state.customEventPayload;
          if (stmt.type === "rss_read") {
            const feed = parseFeed(input.feedXml ?? SAMPLE_FEED);
            feed.topic ||= renderSimText(stmt.url, input, state);
            state.customEventPayload = feed;
          } else state.customEventPayload = decodeNativeValue(evalExpr(stmt.payload, input, state));
          state.customEventDepth += 1;
          pushTrace(
            blockId,
            stmt.type,
            "subflow",
            say('Emit custom event "{stmtName}"', "Événement personnalisé « {stmtName} » envoyé", {
              stmtName: name,
            }),
          );
          for (const customHandler of handlers) {
            const err = runStatements(customHandler.actions, customHandler.nodes);
            if (err) {
              state.customEventDepth -= 1;
              state.customEventPayload = previousPayload;
              return err;
            }
            if (state.stopped) break;
          }
          state.customEventDepth -= 1;
          state.customEventPayload = previousPayload;
          break;
        }
        case "schedule_task": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          state.createdTaskId = "8cb4f0e2-90fb-4b54-a802-cc8fb95ebf86";
          const timestamp = String(evalExpr(stmt.timestamp, input, state));
          const summary = say(
            'Scheduled custom event "{event_name}" at {timestamp} ({createdTaskId}).',
            "Événement personnalisé « {event_name} » programmé à {timestamp} ({createdTaskId}).",
            { event_name: stmt.event_name, timestamp, createdTaskId: state.createdTaskId },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "cancel_task": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const taskId = String(evalExpr(stmt.task_id, input, state));
          const summary = say("Cancelled task {taskId}.", "Tâche {taskId} annulée.", { taskId });
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "return":
          state.returnValue = stmt.value ? evalExpr(stmt.value, input, state) : undefined;
          state.returning = true;
          pushTrace(
            blockId,
            "return",
            "stopped",
            say("Returned from reusable helper", "Retour du sous-flux"),
          );
          return null;
        case "suggest": {
          const listed = suggestedItems(evalExpr(stmt.list, input, state));
          if (!listed) {
            const message = say(
              "Suggestions need a list, or a text with commas.",
              "Les suggestions ont besoin d'une liste, ou d'un texte avec des virgules.",
            );
            pushTrace(blockId, "suggest", "error", message);
            return message;
          }
          const typed =
            stmt.only_matching && completed
              ? (input.options[completed.option] ?? "").trim().toLowerCase()
              : "";
          for (const { name, value } of listed) {
            if (state.suggestions.size === DISCORD_LIMITS.MAX_CHOICES) break;
            if (name && name.toLowerCase().includes(typed) && fitsOption(suggestedKind, value)) {
              state.suggestions.add(name);
            }
          }
          pushTrace(
            blockId,
            "suggest",
            "ran",
            say(
              "{count, plural, one {# choice suggested} other {# choices suggested}}",
              "{count, plural, one {# choix proposé} other {# choix proposés}}",
              { count: state.suggestions.size },
            ),
          );
          break;
        }
        case "confirm": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const label = (template: string) =>
            Array.from(renderSimText(template, input, state))
              .slice(0, DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN)
              .join("");
          const question = renderSimText(stmt.content, input, state);
          messages.push({
            handlerIndex,
            ...(blockId ? { blockId } : {}),
            trigger,
            kind: "reply",
            content: question,
            components: answerButtons(label(stmt.yes_label), label(stmt.no_label), stmt.style),
            ephemeral: stmt.ephemeral,
          });
          waiting = {
            handlerIndex,
            input,
            state: structuredClone(state),
            confirmed: { statements: stmt.then, nodes: node?.then },
            declined: { statements: stmt.else, nodes: node?.else },
          };
          state.stopped = true;
          pushTrace(
            blockId,
            "confirm",
            "stopped",
            say("Asked: {question}", "Question posée : {question}", {
              question: question.slice(0, 40),
            }),
          );
          return null;
        }
        case "paginate": {
          const listed = listedTexts(evalExpr(stmt.list, input, state));
          if (!listed) {
            const message = say(
              "Pages need a list, or a text with commas.",
              "Les pages ont besoin d'une liste, ou d'un texte avec des virgules.",
            );
            pushTrace(blockId, "paginate", "error", message);
            return message;
          }
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const pages: ListPages = {
            title: renderSimText(stmt.title, input, state),
            items: pageItems(listed, stmt.per_page),
            perPage: stmt.per_page,
          };
          messages.push({
            handlerIndex,
            ...(blockId ? { blockId } : {}),
            trigger,
            kind: "reply",
            content: "",
            ...shownPage(pages, messages.length, 0, input.watermark),
            pages,
            ephemeral: stmt.ephemeral,
          });
          pushTrace(
            blockId,
            "paginate",
            "ran",
            say(
              "{count, plural, one {Showed a list of # item} other {Showed a list of # items}}",
              "{count, plural, one {Liste de # élément affichée} other {Liste de # éléments affichée}}",
              { count: pages.items.length },
            ),
          );
          break;
        }
        case "stop":
          state.stopped = true;
          actions.push({
            type: "stop",
            summary: say("Stopped handler execution.", "Exécution arrêtée."),
          });
          pushTrace(
            blockId,
            "stop",
            "stopped",
            say("Stopped handler execution", "Exécution arrêtée"),
          );
          return null;
        case "repeat": {
          const count = Math.trunc(asNumber(evalExpr(stmt.count, input, state)));
          if (count < 0 || count > 25) {
            pushTrace(
              blockId,
              "repeat",
              "error",
              say("Repeat count {count} outside 0..25", "Nombre de tours {count} hors de 0..25", {
                count,
              }),
            );
            return say(
              "Loop count {count} must be between 0 and 25.",
              "Le nombre de tours {count} doit être compris entre 0 et 25.",
              { count },
            );
          }
          pushTrace(
            blockId,
            "repeat",
            "ran",
            say("Repeat {count} time(s)", "Répéter {count} fois", { count }),
          );
          for (let i = 1; i <= count; i += 1) {
            if (stmt.index_var) {
              setVar(state, "local", stmt.index_var, i);
            }
            const err = runStatements(stmt.do, node?.then);
            if (err) return err;
            if (state.stopped) return null;
            if (state.loopSignal === "break") {
              state.loopSignal = undefined;
              break;
            }
            if (state.loopSignal === "continue") {
              state.loopSignal = undefined;
            }
          }
          break;
        }
        case "while": {
          let turns = 0;
          while (isTruthy(evalExpr(stmt.condition, input, state))) {
            if (turns === stmt.max_turns) {
              const message = say(
                "The while loop was not over after {turns, plural, one {# turn} other {# turns}}.",
                "La boucle « tant que » n'était pas terminée après {turns, plural, one {# tour} other {# tours}}.",
                { turns },
              );
              pushTrace(blockId, "while", "error", message);
              return message;
            }
            turns += 1;
            const err = runStatements(stmt.do, node?.then);
            if (err) return err;
            if (state.stopped || state.returning) return null;
            const signal = state.loopSignal;
            state.loopSignal = undefined;
            if (signal === "break") break;
          }
          pushTrace(
            blockId,
            "while",
            "ran",
            say(
              "Ran {turns, plural, one {# turn} other {# turns}}",
              "{turns, plural, one {# tour exécuté} other {# tours exécutés}}",
              { turns },
            ),
          );
          break;
        }
        case "for_each": {
          const raw = String(evalExpr(stmt.list, input, state));
          const sep = stmt.separator || ",";
          const items = raw
            .split(sep)
            .map((item) => item.trim())
            .filter((item) => item.length > 0);
          if (items.length > 25) {
            pushTrace(
              blockId,
              "for_each",
              "error",
              say(
                "List has {itemsCount} items (max 25)",
                "La liste a {itemsCount} éléments (25 au maximum)",
                { itemsCount: items.length },
              ),
            );
            return say(
              "Loop count {itemsCount} must be between 0 and 25.",
              "Le nombre de tours {itemsCount} doit être compris entre 0 et 25.",
              { itemsCount: items.length },
            );
          }
          pushTrace(
            blockId,
            "for_each",
            "ran",
            say("For each ({itemsCount} item(s))", "Pour chaque ({itemsCount} élément(s))", {
              itemsCount: items.length,
            }),
          );
          for (const item of items) {
            setVar(state, "local", stmt.item_var, item);
            const err = runStatements(stmt.do, node?.then);
            if (err) return err;
            if (state.stopped) return null;
            if (state.loopSignal === "break") {
              state.loopSignal = undefined;
              break;
            }
            if (state.loopSignal === "continue") {
              state.loopSignal = undefined;
            }
          }
          break;
        }
        case "for_each_value": {
          const nativeList = decodeNativeValue(evalExpr(stmt.list, input, state));
          if (!Array.isArray(nativeList)) {
            pushTrace(
              blockId,
              "for_each_value",
              "error",
              say("Native for-each needs a list value", "« pour chaque » a besoin d'une liste"),
            );
            return say(
              "Native for-each needs a list value.",
              "« pour chaque » a besoin d'une liste.",
            );
          }
          if (nativeList.length > 25) {
            pushTrace(
              blockId,
              "for_each_value",
              "error",
              say(
                "List has {nativeListCount} items (max 25)",
                "La liste a {nativeListCount} éléments (25 au maximum)",
                { nativeListCount: nativeList.length },
              ),
            );
            return say(
              "Loop count {nativeListCount} must be between 0 and 25.",
              "Le nombre de tours {nativeListCount} doit être compris entre 0 et 25.",
              { nativeListCount: nativeList.length },
            );
          }
          pushTrace(
            blockId,
            "for_each_value",
            "ran",
            say(
              "Native for each ({nativeListCount} item(s))",
              "Pour chaque de la liste ({nativeListCount} élément(s))",
              { nativeListCount: nativeList.length },
            ),
          );
          for (const [index, item] of nativeList.entries()) {
            setVar(state, "local", stmt.item_var, nativeItem(item));
            if (stmt.index_var) setVar(state, "local", stmt.index_var, index);
            const err = runStatements(stmt.do, node?.then);
            if (err) return err;
            if (state.stopped) return null;
            if (state.loopSignal === "break") {
              state.loopSignal = undefined;
              break;
            }
            if (state.loopSignal === "continue") {
              state.loopSignal = undefined;
            }
          }
          break;
        }
        case "break":
          state.loopSignal = "break";
          pushTrace(blockId, "break", "stopped", say("Break loop", "Sortie de la boucle"));
          return null;
        case "continue":
          state.loopSignal = "continue";
          pushTrace(
            blockId,
            "continue",
            "ran",
            say("Next loop iteration", "Tour de boucle suivant"),
          );
          return null;
        case "cooldown": {
          const secs = Math.trunc(asNumber(evalExpr(stmt.seconds, input, state)));
          if (secs < 1 || secs > 2_592_000) {
            pushTrace(
              blockId,
              "cooldown",
              "error",
              say(
                "Cooldown {secs}s out of 1..2592000",
                "Délai de récupération de {secs} s hors de 1..2592000",
                { secs },
              ),
            );
            return say(
              "Cooldown duration {secs}s must be between 1 and 2592000s.",
              "Le délai de récupération de {secs} s doit être compris entre 1 et 2592000 s.",
              { secs },
            );
          }
          const nowSec = Math.floor(Date.now() / 1000);
          const storageKey = `__cd_${stmt.key}`;
          const storedUntil = asNumber(getVar(state, stmt.scope, storageKey));
          if (storedUntil > nowSec) {
            state.cooldownRemaining = storedUntil - nowSec;
            state.cooldownUntil = storedUntil;
            pushTrace(
              blockId,
              "cooldown",
              "branch_then",
              say(
                'Cooldown "{key}" active ({cooldownRemaining}s left)',
                "Délai de récupération « {key} » actif (encore {cooldownRemaining} s)",
                { key: stmt.key, cooldownRemaining: state.cooldownRemaining },
              ),
            );
            const err = runStatements(stmt.on_cooldown, node?.then);
            if (err) return err;
            break;
          }
          const nextUntil = nowSec + secs;
          setVar(state, stmt.scope, storageKey, nextUntil);
          state.cooldownRemaining = 0;
          state.cooldownUntil = nextUntil;
          pushTrace(
            blockId,
            "cooldown",
            "ran",
            say(
              'Cooldown "{key}" set for {secs}s',
              "Délai de récupération « {key} » réglé à {secs} s",
              { key: stmt.key, secs },
            ),
          );
          break;
        }
        case "parallel": {
          const beforeHttp = state.httpResponse;
          let firstError: string | null = null;
          for (let branch = 0; branch < stmt.actions.length; branch += 1) {
            state.httpResponse = beforeHttp;
            const branchError = runStatements(
              [stmt.actions[branch]!],
              node?.then ? [node.then[branch]!] : undefined,
            );
            if (!firstError && branchError) firstError = branchError;
          }
          state.httpResponse = beforeHttp;
          if (firstError) return firstError;
          pushTrace(
            blockId,
            "parallel",
            "ran",
            say(
              "Joined {actionsCount} independent action(s)",
              "{actionsCount} action(s) faites en même temps",
              { actionsCount: stmt.actions.length },
            ),
          );
          break;
        }
        case "retry": {
          let lastError: string | null = null;
          for (let attempt = 0; attempt < stmt.attempts; attempt += 1) {
            const attemptError = runStatements(stmt.actions, node?.then);
            if (!attemptError) {
              pushTrace(
                blockId,
                "retry",
                "ran",
                say(
                  "Succeeded on attempt {value}/{attempts}",
                  "Réussi à l'essai {value}/{attempts}",
                  { value: attempt + 1, attempts: stmt.attempts },
                ),
              );
              lastError = null;
              break;
            }
            lastError = attemptError;
          }
          if (lastError) return lastError;
          break;
        }
        case "action_timeout": {
          const actionError = runStatements(stmt.actions, node?.then);
          if (actionError) return actionError;
          pushTrace(
            blockId,
            "action_timeout",
            "ran",
            say(
              "Completed within {seconds}s in simulation",
              "Terminé en moins de {seconds} s dans la simulation",
              { seconds: stmt.seconds },
            ),
          );
          break;
        }
        case "debounce": {
          const seconds = Math.trunc(asNumber(evalExpr(stmt.seconds, input, state)));
          if (seconds < 1 || seconds > 2_592_000) {
            pushTrace(
              blockId,
              "debounce",
              "error",
              say(
                "Debounce {seconds}s out of 1..2592000",
                "Attente de calme de {seconds} s hors de 1..2592000",
                { seconds },
              ),
            );
            return say(
              "Debounce duration {seconds}s must be between 1 and 2592000s.",
              "L'attente de calme de {seconds} s doit être comprise entre 1 et 2592000 s.",
              { seconds },
            );
          }
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          // A debounce is intentionally delayed: the preview records its durable replacement
          // rather than immediately running the custom-event handler.
          actions.push({
            type: "debounce",
            summary: say(
              'Debounced custom event "{event_name}" in {seconds}s ({scope}:{key}).',
              "Événement personnalisé « {event_name} » envoyé après {seconds} s de calme ({scope}:{key}).",
              { event_name: stmt.event_name, seconds, scope: stmt.scope, key: stmt.key },
            ),
          });
          pushTrace(
            blockId,
            "debounce",
            "ran",
            say(
              "Replaced pending {scope}:{key} event for {seconds}s",
              "Événement {scope}:{key} en attente remplacé pour {seconds} s",
              { scope: stmt.scope, key: stmt.key, seconds },
            ),
          );
          break;
        }
        case "http_request": {
          if (state.httpRequests >= 3) {
            pushTrace(
              blockId,
              "http_request",
              "error",
              say(
                "Reached 3 HTTP requests per run limit",
                "Limite de 3 requêtes HTTP par exécution atteinte",
              ),
            );
            return say(
              "At most 3 HTTP requests can run in a single trigger.",
              "Un déclencheur peut faire au plus 3 requêtes HTTP.",
            );
          }
          state.httpRequests += 1;
          const renderedUrl = renderSimText(stmt.url, input, state).trim();
          if (
            !renderedUrl.startsWith("https://") ||
            renderedUrl.length <= "https://".length ||
            /[\s\p{Cc}]/u.test(renderedUrl)
          ) {
            pushTrace(
              blockId,
              "http_request",
              "error",
              say("Invalid HTTPS URL: {renderedUrl}", "URL HTTPS invalide : {renderedUrl}", {
                renderedUrl,
              }),
            );
            return say(
              "HTTP request URL must use https:// without spaces after replacing placeholders.",
              "L'URL de la requête HTTP doit utiliser https:// et ne pas contenir d'espaces une fois les placeholders remplacés.",
            );
          }
          const renderedQuery = parseSimHttpQuery(stmt.query ?? "", input, state);
          if (typeof renderedQuery === "string") {
            pushTrace(blockId, "http_request", "error", renderedQuery);
            return renderedQuery;
          }
          if (
            stmt.timeout_seconds !== undefined &&
            (!Number.isInteger(stmt.timeout_seconds) ||
              stmt.timeout_seconds < 1 ||
              stmt.timeout_seconds > 30)
          ) {
            pushTrace(
              blockId,
              "http_request",
              "error",
              say(
                "HTTP timeout must be 1..30 seconds",
                "Le délai maximum HTTP doit être de 1..30 secondes",
              ),
            );
            return say(
              "HTTP timeout must be an integer between 1 and 30 seconds.",
              "Le délai maximum HTTP doit être un nombre entier de 1 à 30 secondes.",
            );
          }
          if (
            stmt.retry &&
            (!Number.isInteger(stmt.retry.attempts) ||
              stmt.retry.attempts < 1 ||
              stmt.retry.attempts > 5 ||
              !Number.isInteger(stmt.retry.backoff_seconds) ||
              stmt.retry.backoff_seconds < 1 ||
              stmt.retry.backoff_seconds > 60)
          ) {
            pushTrace(
              blockId,
              "http_request",
              "error",
              say("Invalid retry policy", "Réglages de nouvel essai invalides"),
            );
            return say(
              "HTTP retry attempts must be 1..5 and backoff must be 1..60 seconds.",
              "Le nombre d'essais HTTP doit être de 1..5 et l'attente de 1..60 secondes.",
            );
          }
          if (
            stmt.pagination &&
            (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(stmt.pagination.page_parameter) ||
              !Number.isInteger(stmt.pagination.max_pages) ||
              stmt.pagination.max_pages < 1 ||
              stmt.pagination.max_pages > 10)
          ) {
            pushTrace(
              blockId,
              "http_request",
              "error",
              say("Invalid pagination settings", "Réglages de pagination invalides"),
            );
            return say(
              "HTTP pagination needs a query parameter and 1 to 10 pages.",
              "La pagination HTTP a besoin d'un paramètre d'URL et de 1 à 10 pages.",
            );
          }
          const requestUrl = appendSimQuery(renderedUrl, renderedQuery);
          if (stmt.json_body) {
            const json = JSON.stringify(evalExpr(stmt.json_body, input, state));
            if (json.length > 4000) {
              pushTrace(
                blockId,
                "http_request",
                "error",
                say("JSON body exceeds 4000 characters", "Le corps JSON dépasse 4000 caractères"),
              );
              return say(
                "HTTP request body must be at most 4000 characters.",
                "Le corps de la requête HTTP doit faire au plus 4000 caractères.",
              );
            }
          }
          const mock = input.httpResponse;
          const status = mock?.status ?? 200;
          const ok = mock?.ok ?? (status >= 200 && status < 300);
          let parsedJson: unknown = mock?.json;
          let body = mock?.body ?? "";
          if (parsedJson === undefined && body) {
            try {
              parsedJson = JSON.parse(body);
            } catch {
              parsedJson = undefined;
            }
          }
          if (!body && parsedJson !== undefined) {
            body = JSON.stringify(parsedJson);
          } else if (!body && parsedJson === undefined) {
            parsedJson = {
              status: 200,
              ok: true,
              message: say("Hello from mock API", "Bonjour de l'API simulée"),
            };
            body = JSON.stringify(parsedJson);
          }
          state.httpResponse = { status, ok, body, json: parsedJson, headers: mock?.headers ?? {} };
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const reliability = [
            stmt.timeout_seconds
              ? say("{timeout_seconds}s timeout", "délai maximum {timeout_seconds} s", {
                  timeout_seconds: stmt.timeout_seconds,
                })
              : "",
            stmt.retry && stmt.retry.attempts > 1
              ? say("{attempts} attempts", "{attempts} essais", { attempts: stmt.retry.attempts })
              : "",
            stmt.pagination && stmt.pagination.max_pages > 1
              ? say("{max_pages} pages", "{max_pages} pages", {
                  max_pages: stmt.pagination.max_pages,
                })
              : "",
          ]
            .filter(Boolean)
            .join(", ");
          actions.push({
            type: "http_request",
            summary: `${stmt.method.toUpperCase()} ${requestUrl} → ${status}${reliability ? ` (${reliability})` : ""}`,
          });
          pushTrace(
            blockId,
            "http_request",
            "ran",
            `${stmt.method.toUpperCase()} ${requestUrl} (${status})`,
          );
          break;
        }
        case "webhook_response": {
          if (state.webhookResponse) {
            pushTrace(
              blockId,
              "webhook_response",
              "error",
              say("Webhook response was already sent", "La réponse au webhook a déjà été envoyée"),
            );
            return say(
              "Webhook response was already sent.",
              "La réponse au webhook a déjà été envoyée.",
            );
          }
          if (!Number.isInteger(stmt.status) || stmt.status < 200 || stmt.status > 599) {
            pushTrace(
              blockId,
              "webhook_response",
              "error",
              say("Invalid HTTP status {status}", "Statut HTTP {status} invalide", {
                status: stmt.status,
              }),
            );
            return say(
              "HTTP response status {status} must be between 200 and 599.",
              "Le statut de réponse HTTP {status} doit être compris entre 200 et 599.",
              { status: stmt.status },
            );
          }
          const headers: Array<[string, string]> = [];
          for (const line of (stmt.headers ?? "").split("\n")) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const colon = trimmed.indexOf(":");
            if (colon > 0) {
              headers.push([
                trimmed.slice(0, colon).trim(),
                renderSimText(trimmed.slice(colon + 1).trim(), input, state),
              ]);
            }
          }
          let body: string | undefined;
          if (stmt.status !== 204 && stmt.status !== 304) {
            if (stmt.json_body) {
              body = JSON.stringify(decodeNativeValue(evalExpr(stmt.json_body, input, state)));
              if (body.length > 4000) {
                pushTrace(
                  blockId,
                  "webhook_response",
                  "error",
                  say("JSON body exceeds 4000 characters", "Le corps JSON dépasse 4000 caractères"),
                );
                return say(
                  "Webhook response body exceeds 4000 characters.",
                  "Le corps de la réponse au webhook dépasse 4000 caractères.",
                );
              }
              if (!headers.some(([name]) => name.toLowerCase() === "content-type")) {
                headers.push(["Content-Type", "application/json"]);
              }
            } else if (stmt.body?.trim()) {
              body = renderSimText(stmt.body, input, state);
            }
          }
          state.webhookResponse = {
            status: stmt.status,
            headers,
            ...(body !== undefined ? { body } : {}),
          };
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          actions.push({
            type: "webhook_response",
            summary: `HTTP ${stmt.status}${body ? `: ${body.slice(0, 80)}` : ""}`,
          });
          pushTrace(
            blockId,
            "webhook_response",
            "ran",
            say("Responded with HTTP {status}", "Réponse HTTP {status} envoyée", {
              status: stmt.status,
            }),
          );
          break;
        }
        case "wait":
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          actions.push({
            type: "wait",
            summary: say("Waited {seconds}s.", "Attente de {seconds} s.", {
              seconds: stmt.seconds,
            }),
          });
          pushTrace(
            blockId,
            "wait",
            "ran",
            say("Waited {seconds}s", "Attente de {seconds} s", { seconds: stmt.seconds }),
          );
          break;
        case "wait_until": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const timestamp = String(evalExpr(stmt.timestamp, input, state));
          actions.push({
            type: "wait_until",
            summary: say("Waited until {timestamp}.", "Attente jusqu'à {timestamp}.", {
              timestamp,
            }),
          });
          pushTrace(
            blockId,
            "wait_until",
            "ran",
            say("Waited until {timestamp}", "Attente jusqu'à {timestamp}", { timestamp }),
          );
          break;
        }
        case "debug_log": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const message = renderSimText(
            stmt.message.replace(
              /\{server:[^}]*\}/g,
              say("[server value redacted]", "[valeur du serveur masquée]"),
            ),
            input,
            state,
          );
          actions.push({
            type: "debug_log",
            summary: say("Debug: {message}", "Journal : {message}", { message }),
          });
          pushTrace(blockId, "debug_log", "ran", message);
          break;
        }
        case "trace_branch": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const label = renderSimText(
            stmt.label.replace(
              /\{server:[^}]*\}/g,
              say("[server value redacted]", "[valeur du serveur masquée]"),
            ),
            input,
            state,
          );
          actions.push({
            type: "trace_branch",
            summary: say("Trace branch: {label}", "Chemin marqué : {label}", { label }),
          });
          pushTrace(blockId, "trace_branch", "ran", label);
          break;
        }
        case "measure_duration": {
          const actionError = runStatements(stmt.actions, node?.then);
          if (actionError) return actionError;
          actions.push({
            type: "measure_duration",
            summary: say(
              "Measured duration: {renderSimText} (simulated)",
              "Durée mesurée : {renderSimText} (simulée)",
              { renderSimText: renderSimText(stmt.label, input, state) },
            ),
          });
          pushTrace(
            blockId,
            "measure_duration",
            "ran",
            say("Measured nested actions", "Actions mesurées"),
          );
          break;
        }
        case "increment_metric": {
          const by = Math.trunc(asNumber(evalExpr(stmt.by, input, state)));
          if (by < 1) {
            const message = say(
              "Metric increment must be at least 1.",
              "Un compteur doit augmenter d'au moins 1.",
            );
            pushTrace(blockId, "increment_metric", "error", message);
            return message;
          }
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          actions.push({
            type: "increment_metric",
            summary: say("Metric {stmtName} +{by}", "Compteur {stmtName} +{by}", {
              stmtName: stmt.name,
              by,
            }),
          });
          pushTrace(blockId, "increment_metric", "ran", `${stmt.name} +${by}`);
          break;
        }
        case "sample": {
          if (stmt.rate_percent !== 100) {
            pushTrace(
              blockId,
              "sample",
              "ran",
              say(
                "Skipped sampled actions ({rate_percent}% in simulation)",
                "Actions de l'échantillon ignorées ({rate_percent} % dans la simulation)",
                { rate_percent: stmt.rate_percent },
              ),
            );
            break;
          }
          pushTrace(
            blockId,
            "sample",
            "ran",
            say("100% sample selected", "Échantillon de 100 % retenu"),
          );
          const actionError = runStatements(stmt.actions, node?.then);
          if (actionError) return actionError;
          break;
        }
        case "notify_owner": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const message = renderSimText(
            stmt.message.replace(
              /\{server:[^}]*\}/g,
              say("[server value redacted]", "[valeur du serveur masquée]"),
            ),
            input,
            state,
          );
          actions.push({
            type: "notify_owner",
            summary: say("Owner alert: {message}", "Message au propriétaire : {message}", {
              message,
            }),
          });
          pushTrace(blockId, "notify_owner", "ran", message);
          break;
        }
        case "reply":
        case "followup_interaction":
        case "send_message":
        case "send_temporary_message":
        case "update_message":
        case "edit_message": {
          if (stmt.type === "reply" && input.failedRun?.answerable === false) {
            pushTrace(
              blockId,
              "reply",
              "ran",
              say(
                "Skipped: the failed run has nobody to answer",
                "Ignoré : l'exécution échouée n'a personne à qui répondre",
              ),
            );
            break;
          }
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const kind =
            stmt.type === "reply"
              ? "reply"
              : stmt.type === "followup_interaction"
                ? "interaction follow-up"
                : stmt.type === "send_message"
                  ? "message"
                  : stmt.type === "send_temporary_message"
                    ? "temporary message"
                    : "updated message";
          const rendered = renderSimText(stmt.content, input, state);
          const { components, error: componentError } = renderComponents(
            "components" in stmt ? stmt.components : undefined,
            {
              content: rendered,
              files: "attachments" in stmt ? (stmt.attachments?.length ?? 0) : 0,
            },
            input,
            state,
          );
          if (componentError) {
            pushTrace(blockId, stmt.type, "error", componentError);
            return componentError;
          }
          messages.push({
            handlerIndex,
            ...(blockId ? { blockId } : {}),
            trigger,
            kind,
            content: rendered,
            embeds: renderEmbeds("embeds" in stmt ? stmt.embeds : undefined, input, state),
            components,
            ...("poll" in stmt && stmt.poll ? { poll: renderPoll(stmt.poll, input, state) } : {}),
            ...("attachments" in stmt && stmt.attachments
              ? {
                  attachments: stmt.attachments.map((att) =>
                    renderAttachment(att, program, input, state),
                  ),
                }
              : {}),
            ephemeral:
              stmt.type === "reply" || stmt.type === "followup_interaction"
                ? stmt.ephemeral
                : false,
          });
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("Sent {kind}{content}{deletion}", "Envoi : {kind}{content}{deletion}", {
              kind: messageKindWord(kind),
              content: rendered ? `: ${rendered.slice(0, 40)}` : "",
              deletion:
                stmt.type === "send_temporary_message"
                  ? say(" (deletes after {seconds}s)", " (supprimé après {seconds} s)", {
                      seconds: stmt.delete_after_seconds,
                    })
                  : "",
            }),
          );
          break;
        }
        case "edit_original_interaction_response":
        case "delete_original_interaction_response": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const detail =
            stmt.type === "edit_original_interaction_response"
              ? say(
                  "Edited original interaction response: {0}",
                  "Première réponse modifiée : {0}",
                  { 0: renderSimText(stmt.content, input, state).slice(0, 40) },
                )
              : say("Deleted original interaction response", "Première réponse supprimée");
          actions.push({ type: stmt.type, summary: detail });
          pushTrace(blockId, stmt.type, "ran", detail);
          break;
        }
        case "defer_interaction": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const detail = stmt.ephemeral
            ? say(
                "Deferred interaction with an ephemeral response.",
                "« réfléchit… » affiché, visible uniquement par la personne.",
              )
            : say("Deferred interaction.", "« réfléchit… » affiché.");
          actions.push({ type: stmt.type, summary: detail });
          pushTrace(blockId, stmt.type, "ran", detail);
          break;
        }
        case "remove_user_reaction": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const user = renderSimText(stmt.user_id, input, state);
          actions.push({
            type: stmt.type,
            summary: say(
              "Removed {renderSimText} reaction from {value}",
              "Réaction {renderSimText} de {value} retirée",
              { renderSimText: renderSimText(stmt.emoji, input, state), value: user || "user" },
            ),
          });
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say(
              "Removed {renderSimText} reaction from {value}",
              "Réaction {renderSimText} de {value} retirée",
              { renderSimText: renderSimText(stmt.emoji, input, state), value: user || "user" },
            ),
          );
          break;
        }
        case "direct_message": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const rendered = renderSimText(stmt.content, input, state);
          messages.push({
            handlerIndex,
            ...(blockId ? { blockId } : {}),
            trigger,
            kind: "direct message",
            content: rendered,
            ephemeral: false,
          });
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("Sent DM: {0}", "Message privé envoyé : {0}", { 0: rendered.slice(0, 40) }),
          );
          break;
        }
        case "show_modal":
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          messages.push({
            handlerIndex,
            ...(blockId ? { blockId } : {}),
            trigger,
            kind: "modal",
            content: "",
            modal: {
              id: stmt.id,
              title: renderSimText(stmt.title, input, state),
              inputs: renderModalInputs(stmt.inputs, input, state),
            },
            ephemeral: false,
          });
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say('Opened modal "{stmtId}"', "Formulaire « {stmtId} » ouvert", { stmtId: stmt.id }),
          );
          break;
        case "create_forum_post":
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          messages.push({
            handlerIndex,
            ...(blockId ? { blockId } : {}),
            trigger,
            kind: "forum post",
            content: renderSimText(stmt.content, input, state),
            embeds: [
              {
                title: renderSimText(stmt.title, input, state),
                fields: [],
                timestamp: false,
              },
              ...(renderEmbeds(stmt.embeds, input, state) ?? []),
            ],
            ephemeral: false,
          });
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say('Created forum post "{title}"', "Post de forum « {title} » créé", {
              title: stmt.title,
            }),
          );
          break;
        case "add_role":
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          state.roles.add(stmt.role_id);
          actions.push({
            type: stmt.type,
            summary: say("Gave role {role_id} to user.", "Rôle {role_id} donné à l'utilisateur.", {
              role_id: stmt.role_id,
            }),
          });
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("Added role {role_id}", "Rôle {role_id} donné", { role_id: stmt.role_id }),
          );
          break;
        case "remove_role":
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          state.roles.delete(stmt.role_id);
          actions.push({
            type: stmt.type,
            summary: say(
              "Removed role {role_id} from user.",
              "Rôle {role_id} retiré à l'utilisateur.",
              { role_id: stmt.role_id },
            ),
          });
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("Removed role {role_id}", "Rôle {role_id} retiré", { role_id: stmt.role_id }),
          );
          break;
        case "create_channel": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const renderedName = renderSimText(stmt.name, input, state);
          state.createdChannelId = "123456789012345680";
          state.createdChannelName = renderedName;
          const summary = say(
            "Created {kind} channel #{renderedName} ({createdChannelId}).",
            "Salon {kind} #{renderedName} créé ({createdChannelId}).",
            {
              kind: channelKindWord(stmt.kind),
              renderedName,
              createdChannelId: state.createdChannelId,
            },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "create_temporary_voice": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const name = renderSimText(stmt.name, input, state);
          state.createdChannelId = "123456789012345680";
          state.createdChannelName = name;
          const summary = say(
            "Created temporary voice channel #{name} ({createdChannelId}) and moved {member} in it. It is deleted once empty.",
            "Salon vocal temporaire #{name} ({createdChannelId}) créé, et {member} y a été déplacé. Il est supprimé une fois vide.",
            {
              name,
              createdChannelId: state.createdChannelId,
              member: input.userName || "SampleUser",
            },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "create_role": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const renderedName = renderSimText(stmt.name, input, state);
          state.createdRoleId = "123456789012345682";
          state.createdRoleName = renderedName;
          const summary = say(
            "Created role @{renderedName} ({createdRoleId}).",
            "Rôle @{renderedName} créé ({createdRoleId}).",
            { renderedName, createdRoleId: state.createdRoleId },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_role": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const name = renderSimText(stmt.name, input, state);
          const summary = say("Updated role {role_id}: {name}", "Rôle {role_id} modifié : {name}", {
            role_id: stmt.role_id,
            name,
          });
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "set_role_position": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say(
            "Moved role {renderSimText} to position {position}.",
            "Rôle {renderSimText} déplacé à la position {position}.",
            { renderSimText: renderSimText(stmt.role_id, input, state), position: stmt.position },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_guild": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const name = stmt.name
            ? say(' to "{renderSimText}"', " : « {renderSimText} »", {
                renderSimText: renderSimText(stmt.name, input, state),
              })
            : "";
          const icon = stmt.icon ? say(" and updated its icon", " et nouvelle icône") : "";
          const summary = say("Updated server{name}{icon}.", "Serveur modifié{name}{icon}.", {
            name,
            icon,
          });
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_guild_widget": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const channel = stmt.clear_channel
            ? say(" and cleared the invitation channel", " et salon d'invitation retiré")
            : stmt.channel_id
              ? say(
                  " with invitation channel {renderSimText}",
                  " avec le salon d'invitation {renderSimText}",
                  { renderSimText: renderSimText(stmt.channel_id, input, state) },
                )
              : "";
          const summary = say(
            "{value} server widget{channel}.",
            "{value} : widget du serveur{channel}.",
            {
              value: stmt.enabled ? say("Enabled", "Activé") : say("Disabled", "Désactivé"),
              channel,
            },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_guild_rules_channel": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const channel = stmt.clear_channel
            ? say("Cleared server rules channel.", "Salon du règlement retiré.")
            : say(
                "Set server rules channel to {renderSimText}.",
                "Salon du règlement réglé sur {renderSimText}.",
                { renderSimText: renderSimText(stmt.channel_id ?? "", input, state) },
              );
          actions.push({ type: stmt.type, summary: channel });
          pushTrace(blockId, stmt.type, "ran", channel);
          break;
        }
        case "update_guild_public_updates_channel": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const channel = stmt.clear_channel
            ? say(
                "Cleared server public updates channel.",
                "Salon des annonces de la communauté retiré.",
              )
            : say(
                "Set server public updates channel to {renderSimText}.",
                "Salon des annonces de la communauté réglé sur {renderSimText}.",
                { renderSimText: renderSimText(stmt.channel_id ?? "", input, state) },
              );
          actions.push({ type: stmt.type, summary: channel });
          pushTrace(blockId, stmt.type, "ran", channel);
          break;
        }
        case "update_guild_system_channel": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const channel = stmt.clear_channel
            ? say("Cleared server system channel.", "Salon des messages système retiré.")
            : say(
                "Set server system channel to {renderSimText}.",
                "Salon des messages système réglé sur {renderSimText}.",
                { renderSimText: renderSimText(stmt.channel_id ?? "", input, state) },
              );
          actions.push({ type: stmt.type, summary: channel });
          pushTrace(blockId, stmt.type, "ran", channel);
          break;
        }
        case "update_automod_rule": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const name = renderSimText(stmt.name, input, state);
          const summary = say(
            "{value} AutoMod rule {rule_id}: {name}",
            "{value} : règle AutoMod {rule_id}, {name}",
            {
              value: stmt.enabled ? say("Enabled", "Activé") : say("Disabled", "Désactivé"),
              rule_id: stmt.rule_id,
              name,
            },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "delete_automod_rule": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say(
            "Deleted AutoMod rule {rule_id}",
            "Règle AutoMod {rule_id} supprimée",
            { rule_id: stmt.rule_id },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "create_guild_sticker": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say(
            "Created server sticker {renderSimText}.",
            "Autocollant {renderSimText} créé.",
            { renderSimText: renderSimText(stmt.name, input, state) },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_guild_sticker": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say(
            "Updated server sticker {renderSimText}.",
            "Autocollant {renderSimText} modifié.",
            { renderSimText: renderSimText(stmt.sticker_id, input, state) },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "create_guild_emoji": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say(
            "Created server emoji {renderSimText}.",
            "Emoji {renderSimText} créé.",
            { renderSimText: renderSimText(stmt.name, input, state) },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "delete_guild_emoji": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say(
            "Deleted server emoji {renderSimText}.",
            "Emoji {renderSimText} supprimé.",
            { renderSimText: renderSimText(stmt.emoji_id, input, state) },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_guild_emoji": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say(
            "Renamed server emoji {renderSimText} to {renderSimText2}.",
            "Emoji {renderSimText} renommé en {renderSimText2}.",
            {
              renderSimText: renderSimText(stmt.emoji_id, input, state),
              renderSimText2: renderSimText(stmt.name, input, state),
            },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "delete_guild_sticker": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say(
            "Deleted server sticker {renderSimText}.",
            "Autocollant {renderSimText} supprimé.",
            { renderSimText: renderSimText(stmt.sticker_id, input, state) },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "create_invite": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          state.createdInviteCode = "xyz789";
          const summary = say(
            "Created invite https://discord.gg/{createdInviteCode}.",
            "Invitation https://discord.gg/{createdInviteCode} créée.",
            { createdInviteCode: state.createdInviteCode },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "create_scheduled_event": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const name = renderSimText(stmt.name, input, state);
          state.createdEventId = "123456789012345683";
          const summary = say(
            'Created scheduled event "{name}" ({createdEventId}).',
            "Événement programmé « {name} » créé ({createdEventId}).",
            { name, createdEventId: state.createdEventId },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_scheduled_event": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const name = renderSimText(stmt.name, input, state);
          const summary = say(
            "Updated scheduled event {event_id}: {name}.",
            "Événement programmé {event_id} modifié : {name}.",
            { event_id: stmt.event_id, name },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "create_webhook": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const name = renderSimText(stmt.name, input, state);
          state.createdWebhookId = "123456789012345684";
          const summary = say(
            'Created webhook "{name}" ({createdWebhookId}).',
            "Webhook « {name} » créé ({createdWebhookId}).",
            { name, createdWebhookId: state.createdWebhookId },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_webhook": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const webhookId = renderSimText(stmt.webhook_id, input, state);
          const name = renderSimText(stmt.name, input, state);
          const channel = stmt.channel_id
            ? say(
                " and moved it to channel {renderSimText}",
                " et déplacé vers le salon {renderSimText}",
                { renderSimText: renderSimText(stmt.channel_id, input, state) },
              )
            : "";
          const summary = say(
            'Updated webhook {webhookId} to "{name}"{channel}.',
            "Webhook {webhookId} renommé en « {name} »{channel}.",
            { webhookId, name, channel },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "execute_webhook": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const rendered = renderSimText(stmt.content, input, state);
          const kind: PreviewMessage["kind"] = stmt.username
            ? `webhook (${stmt.username})`
            : "webhook";
          messages.push({
            handlerIndex,
            ...(blockId ? { blockId } : {}),
            trigger,
            kind,
            content: rendered,
            embeds: renderEmbeds(stmt.embeds, input, state),
            ephemeral: false,
          });
          const threadId = stmt.thread_id ? renderSimText(stmt.thread_id, input, state) : undefined;
          pushTrace(
            blockId,
            stmt.type,
            "ran",
            say("Sent {kind}{thread}{content}", "Envoi : {kind}{thread}{content}", {
              kind: messageKindWord(kind),
              thread: threadId
                ? say(" (thread {threadId})", " (fil {threadId})", { threadId })
                : "",
              content: rendered ? `: ${rendered.slice(0, 40)}` : "",
            }),
          );
          break;
        }
        case "delete_webhook": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const webhookId = renderSimText(stmt.webhook_id, input, state);
          const summary = say("Deleted webhook {webhookId}.", "Webhook {webhookId} supprimé.", {
            webhookId,
          });
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "create_stage_instance":
        case "update_stage_instance": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const ch = renderSimText(stmt.channel_id, input, state);
          const topic = renderSimText(stmt.topic, input, state);
          const verb =
            stmt.type === "create_stage_instance"
              ? say("Started", "Démarrée")
              : say("Updated", "Modifiée");
          const summary = say(
            '{verb} Stage in channel {ch}: "{topic}".',
            "{verb} : conférence du salon {ch}, « {topic} ».",
            { verb, ch, topic },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "delete_stage_instance": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const ch = renderSimText(stmt.channel_id, input, state);
          const summary = say(
            "Ended Stage in channel {ch}.",
            "Conférence du salon {ch} terminée.",
            { ch },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "update_channel": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const ch = renderSimText(stmt.channel_id, input, state);
          const parts: string[] = [];
          if (stmt.name) parts.push(`name="${renderSimText(stmt.name, input, state)}"`);
          if (stmt.topic) parts.push(`topic="${renderSimText(stmt.topic, input, state)}"`);
          if (stmt.slowmode_seconds !== undefined) {
            parts.push(`slowmode=${stmt.slowmode_seconds}s`);
          }
          const summary = say(
            "Updated channel {channel}{changes}.",
            "Salon {channel} modifié{changes}.",
            {
              channel: ch,
              changes: parts.length > 0 ? ` (${parts.join(", ")})` : "",
            },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "trigger_typing": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const ch = renderSimText(stmt.channel_id, input, state);
          const summary = say(
            "Triggered typing indicator in channel {ch}.",
            "« écrit… » affiché dans le salon {ch}.",
            { ch },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "set_channel_permission": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const ch = renderSimText(stmt.channel_id, input, state);
          const tgt = renderSimText(stmt.target_id, input, state);
          const summary = say(
            "Set {preset} on channel {ch} for {target_kind} {tgt}.",
            "Permission du salon {ch} pour {target_kind} {tgt} : {preset}.",
            {
              preset: presetWord(stmt.preset),
              ch,
              target_kind: targetKindWord(stmt.target_kind),
              tgt,
            },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        case "set_member_role": {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const role = renderSimText(stmt.role_id, input, state);
          const member = renderSimText(stmt.member_id, input, state);
          const summary = say(
            "{action, select, add {Added} other {Removed}} role {role} on {member}.",
            "{action, select, add {Donné} other {Retiré}} : rôle {role} pour {member}.",
            { action: stmt.action, role, member },
          );
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
        default: {
          if (!trackEffect())
            return say(
              "Reached simulated effect cap.",
              "Nombre maximum d'actions simulées atteint.",
            );
          const summary = say("Executed {g}.", "Simulé : {g}.", {
            g: actionWord(stmt.type.replace(/_/g, " ")),
          });
          actions.push({ type: stmt.type, summary });
          pushTrace(blockId, stmt.type, "ran", summary);
          break;
        }
      }
    }
    return null;
  };

  let error: string | null;
  try {
    if (!resumed && handler.trigger.type === "rss_item") {
      const item = parseFeed(input.feedXml ?? SAMPLE_FEED).items[0];
      if (!item)
        throw new FeedError(
          say("Add one item to the simulated feed.", "Ajoutez un article au flux simulé."),
        );
      state.customEventPayload = { ...item, feed: handler.trigger.url };
    }
    error = resumed
      ? runStatements(resumed.statements, resumed.nodes)
      : runStatements(handler.actions, map?.handlers[handlerIndex]?.actions);
  } catch (reason) {
    if (!(reason instanceof SimulationError)) throw reason;
    error = reason.message;
  }
  if (completed) {
    const names = [...state.suggestions];
    actions.push({
      type: "suggest",
      summary:
        names.length > 0
          ? say("Suggested: {names}", "Suggestions : {names}", { names: names.join(", ") })
          : say("Nothing to suggest.", "Rien à suggérer."),
    });
  }
  const writes = new Map(state.writes);
  let warnings = state.warnings;
  const onError = program.handlers.findIndex((item) => item.trigger.type === "on_error");
  if (error && onError >= 0 && onError !== handlerIndex && !completed) {
    const saved = [...writes].filter(([, write]) => write.scope !== "local");
    const followed = simulateHandler(
      program,
      onError,
      {
        ...input,
        variables: {
          ...input.variables,
          ...Object.fromEntries(saved.map(([key, write]) => [key, write.value])),
        },
        warnings,
        failedRun: {
          message: error,
          trigger: serverTriggerLabel(handler.trigger),
          answerable: ANSWERABLE_TRIGGERS.has(handler.trigger.type),
        },
      },
      map,
    );
    messages.push(...followed.messages);
    actions.push(...followed.actions);
    trace.push(...followed.trace);
    warnings = followed.warnings;
    for (const write of followed.variableWrites) {
      writes.set(`${write.scope}:${write.name}`, write);
    }
  }
  return {
    trigger,
    messages,
    actions,
    variableWrites: [...writes.values()],
    warnings,
    trace,
    ...(state.webhookResponse ? { webhookResponse: state.webhookResponse } : {}),
    ...(waiting ? { waiting } : {}),
    error,
  };
}

/** Run what is under the button the person clicked, with what the run knew when it asked. */
export function answerConfirmation(
  program: Program,
  waiting: WaitingRun,
  confirmed: boolean,
  map?: ProgramMap | null,
): SimulationResult {
  const state = structuredClone(waiting.state);
  return simulateHandler(program, waiting.handlerIndex, waiting.input, map, {
    ...(confirmed ? waiting.confirmed : waiting.declined),
    state: {
      ...state,
      writes: new Map(),
      subflowDepth: 0,
      customEventDepth: 0,
      returning: false,
      stopped: false,
      httpRequests: 0,
      work: 0,
    },
  });
}

/** Show another page of the list in one of the messages. Nothing runs. */
export function turnPage(
  result: SimulationResult,
  messageIndex: number,
  page: number,
  watermark?: Watermark | null,
): SimulationResult {
  return {
    ...result,
    messages: result.messages.map((message, index) =>
      index === messageIndex && message.pages
        ? { ...message, ...shownPage(message.pages, index, page, watermark) }
        : message,
    ),
  };
}

function shownPage(
  pages: ListPages,
  messageIndex: number,
  page: number,
  watermark: Watermark | null | undefined,
): Pick<PreviewMessage, "embeds" | "components"> {
  const { embeds, components } = listPage(pages, messageIndex, page);
  return {
    embeds: watermark ? applyWatermark(embeds, watermark.iconUrl) : embeds,
    components,
  };
}
