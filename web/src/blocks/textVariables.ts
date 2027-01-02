/** The variables a text can use where it is written, and what is wrong with those it uses. */
import type * as Blockly from "blockly";
import type { Locale } from "../i18n/locales.ts";
import type { AppCopy } from "../lib/i18nCopy.ts";
import type { Scope } from "../types.ts";
import { blockLabel } from "./catalog.ts";
import type { DiscordResourceKind } from "./fieldSessions.ts";
import {
  CONTEXT_FIELDS,
  PLACEHOLDER_ENTRIES,
  type PlaceholderEntry,
  type PlaceholderGroup,
  placeholderExample,
} from "./placeholders.ts";
import { type TextUse, createdIdFor, textUse } from "./textFields.ts";
import { variableOutputType } from "./typeInference.ts";
import type { ValueType } from "./valueTypes.ts";
import {
  type Availability,
  type VariableScope,
  VariableFlow,
  availabilityOf,
  familyOf,
  producerOf,
} from "./variableScope.ts";
import { pairText } from "../i18n/catalog.ts";

/** A variable as the writing help offers it. */
export interface TextVariable {
  token: string;
  group: PlaceholderGroup;
  type: ValueType;
  description: string;
  example: string;
  availability: Availability;
}

export type TokenProblem =
  | { kind: "unknown"; suggestion: string | null }
  /** The trigger never gives it. */
  | { kind: "unavailable" }
  /** A block that fills it must come first. */
  | { kind: "needsBlock"; type: string }
  | { kind: "unknownOption"; name: string }
  | { kind: "unknownField"; name: string }
  /** A variable no block sets before this point, though one does further on. */
  | { kind: "setLater"; name: string }
  | { kind: "neverSet"; name: string }
  /** Only filled as a message is sent, and this is read before. */
  | { kind: "tooEarly" }
  /** The field is sent as typed. */
  | { kind: "fixedField" }
  | { kind: "secret" };

export interface TextToken {
  /** With its braces. */
  token: string;
  start: number;
  end: number;
  problem: TokenProblem | null;
}

const SCOPE_PREFIXES: Readonly<Record<string, Scope>> = {
  var: "local",
  bot: "bot",
  guild: "guild",
  channel: "channel",
  member: "member",
  user: "user",
  message: "message",
  server: "server",
};

const PREFIX_OF_SCOPE = new Map(
  Object.entries(SCOPE_PREFIXES).map(([prefix, scope]) => [scope, prefix]),
);

const ENTRIES: ReadonlyMap<string, PlaceholderEntry> = new Map(
  PLACEHOLDER_ENTRIES.map((entry) => [entry.token.slice(1, -1), entry]),
);

/** Other spellings the bot reads, which the catalogue does not list. */
const ALIASES: Readonly<Record<string, string>> = {
  "user.mention": "user",
  "target.mention": "target",
  "reaction.emoji": "emoji",
};

/** What the writing help shows first: what this program defines, then what Discord gives. */
const GROUP_ORDER: readonly PlaceholderGroup[] = [
  "input",
  "variable",
  "created",
  "response",
  "webhook",
  "event",
  "user",
  "message",
  "channel",
  "time",
  "interaction",
];

/** What holds a Discord ID of each kind, and the command options that give one. */
const ID_VARIABLES: Readonly<
  Record<DiscordResourceKind, { tokens: readonly string[]; options: readonly string[] }>
> = {
  channel: {
    tokens: ["{channel.id}", "{created.channel.id}", "{channel.parent_id}", "{selected}"],
    options: ["channel"],
  },
  role: {
    tokens: ["{role.id}", "{created.role.id}", "{selected}"],
    options: ["role", "mentionable"],
  },
  member: {
    tokens: ["{user.id}", "{target.id}", "{target.author.id}", "{message.author.id}", "{selected}"],
    options: ["user", "mentionable"],
  },
};

/** Words between braces that read as a variable. JSON, patterns and lone letters do not. */
const TOKEN = /\{([a-z][a-z_]*(?:[.:][^{}\s"',]+)*)\}/gi;

const OPTION_TYPES: Readonly<Record<string, ValueType>> = {
  integer: "Number",
  number: "Number",
  boolean: "Boolean",
};

const isLate = (name: string): boolean =>
  name.startsWith("created.") || name.startsWith("http.") || name.startsWith("discord.read.");

/** Decisions and sums are made before the first action runs. */
const DECIDES = /^(logic_(?!ternary)|value_(math|number|clamp|map|parse|compare|length|regex))/;

/**
 * Whether what is created on the way is filled where this text ends up. A text in a slot goes
 * with the value it is part of.
 */
function filledWhenSent(block: Blockly.Block, use: TextUse): boolean {
  if (use !== "text" || block.type !== "value_text") {
    return use === "message";
  }
  let holder = block.getParent();
  while (holder?.outputConnection) {
    if (DECIDES.test(holder.type)) {
      return false;
    }
    holder = holder.getParent();
  }
  if (!holder) {
    return true;
  }
  if (holder.type.startsWith("logic_") || holder.type.startsWith("flow_http_")) {
    return false;
  }
  // A saved variable keeps the text as it is now, for runs where nothing was created.
  return holder.getFieldValue("SCOPE") === null || holder.getFieldValue("SCOPE") === "local";
}

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/** Reads the texts of one workspace. Make a new one after the program changed. */
export class TextVariables {
  private readonly flow: VariableFlow;
  private readonly workspace: Blockly.Workspace;
  private readonly locale: Locale;

  constructor(workspace: Blockly.Workspace, locale: Locale) {
    this.workspace = workspace;
    this.locale = locale;
    this.flow = new VariableFlow(workspace);
  }

  /** The variables to offer in a field, the program's own first. */
  offered(block: Blockly.Block, field: string): TextVariable[] {
    const use = textUse(block.type, field);
    if (use === null || use === "fixed") {
      return [];
    }
    const scope = this.flow.at(block);
    const late = filledWhenSent(block, use);
    const createdId = use === "id" ? createdIdFor(field) : null;
    return this.known(scope)
      .filter(({ token }) => {
        const name = token.slice(1, -1);
        return !isLate(name) || late || name === createdId;
      })
      .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  }

  /** The variables that hold the ID of a channel, a role or a member. */
  offeredIds(block: Blockly.Block, field: string, kind: DiscordResourceKind): TextVariable[] {
    const { tokens, options } = ID_VARIABLES[kind];
    return this.offered(block, field).filter(({ token, group }) => {
      const option = /^\{option\.(.+)\}$/.exec(token)?.[1];
      return option === undefined
        ? group === "variable" || tokens.includes(token)
        : options.includes(String(this.optionNamed(option)?.getFieldValue("KIND")));
    });
  }

  private optionNamed(name: string): Blockly.Block | undefined {
    return this.workspace
      .getBlocksByType("command_option")
      .find((option) => option.getFieldValue("NAME") === name);
  }

  private known(scope: VariableScope): TextVariable[] {
    const given: TextVariable[] = [];
    for (const [name, entry] of ENTRIES) {
      const availability = availabilityOf(name, scope);
      if (name.includes(":") || name === "option.NAME" || name === "modal.ID" || !availability) {
        continue;
      }
      given.push({
        ...entry,
        description: pairText(entry.description, this.locale),
        example: placeholderExample(entry, this.locale),
        availability,
      });
    }
    const inputs: TextVariable[] = [];
    for (const [name, availability] of scope.variables) {
      const input = /^(option|modal)\.(.+)$/.exec(name);
      if (input && ENTRIES.get(name) === undefined) {
        inputs.push({ ...this.inputVariable(input[1], input[2]), availability });
      }
    }
    return [...inputs, ...this.ownVariables(scope), ...given];
  }

  /** An option of the command or a field of the form, with the words its block gives it. */
  private inputVariable(kind: string, name: string): Omit<TextVariable, "availability"> {
    const isOption = kind === "option";
    const block = isOption
      ? this.optionNamed(name)
      : this.workspace
          .getBlocksByType("modal_text_input")
          .find((candidate) => candidate.getFieldValue("ID") === name);
    const entry = ENTRIES.get(isOption ? "option.NAME" : "modal.ID")!;
    const words = String(block?.getFieldValue(isOption ? "DESCRIPTION" : "LABEL") ?? "").trim();
    return {
      ...entry,
      token: `{${kind}.${name}}`,
      type: OPTION_TYPES[String(block?.getFieldValue("KIND"))] ?? "String",
      description: words || pairText(entry.description, this.locale),
      example: "",
    };
  }

  private ownVariables(scope: VariableScope): TextVariable[] {
    const variables: TextVariable[] = [];
    for (const [prefix, variableScope] of Object.entries(SCOPE_PREFIXES)) {
      // `{guild:…}` reads the same variables.
      if (variableScope === "server") {
        continue;
      }
      const readable = availabilityOf(`scope:${variableScope}`, scope);
      if (!readable) {
        continue;
      }
      const entry = ENTRIES.get(`${prefix}:NAME`)!;
      for (const name of [...this.flow.writtenNames(variableScope)].sort()) {
        const availability =
          variableScope === "local" ? availabilityOf(`var:${name}`, scope) : "sometimes";
        if (availability) {
          variables.push({
            ...entry,
            token: `{${prefix}:${name}}`,
            type: variableOutputType(this.workspace, variableScope, name) ?? "String",
            description: pairText(entry.description, this.locale),
            example: "",
            availability,
          });
        }
      }
    }
    return variables;
  }

  /** The variables a text names, in order, with what is wrong where it is written. */
  read(block: Blockly.Block, field: string, text: string): TextToken[] {
    const use = textUse(block.type, field);
    if (use === null || !text.includes("{")) {
      return [];
    }
    let scope: VariableScope | null = null;
    return [...text.matchAll(TOKEN)].flatMap((match) => {
      const name = match[1];
      const token = { token: match[0], start: match.index, end: match.index + match[0].length };
      if (use === "fixed") {
        return this.isKnown(name) ? [{ ...token, problem: { kind: "fixedField" } as const }] : [];
      }
      scope ??= this.flow.at(block);
      const problem =
        this.problemOf(name, scope) ?? this.timingProblem(block, field, use, text, name);
      return [{ ...token, problem: name.startsWith("secret:") ? secretProblem(block) : problem }];
    });
  }

  /** What is wrong with reading a variable in a block, wherever its text ends up. */
  problemAt(block: Blockly.Block, name: string): TokenProblem | null {
    return this.problemOf(name, this.flow.at(block));
  }

  private isKnown(name: string): boolean {
    const family = familyOf(name);
    return (
      ENTRIES.has(name) ||
      name in ALIASES ||
      family !== null ||
      name.split(":", 1)[0] in SCOPE_PREFIXES
    );
  }

  private problemOf(name: string, scope: VariableScope): TokenProblem | null {
    const separator = name.indexOf(":");
    if (separator > 0) {
      const variableScope = SCOPE_PREFIXES[name.slice(0, separator)];
      return variableScope
        ? this.variableProblem(variableScope, name.slice(separator + 1), scope)
        : { kind: "unknown", suggestion: null };
    }
    if (!this.isKnown(name)) {
      return { kind: "unknown", suggestion: this.closest(name, scope) };
    }
    if (availabilityOf(name, scope)) {
      return null;
    }
    if (name.startsWith("option.")) {
      return availabilityOf("scope:options", scope)
        ? { kind: "unknownOption", name: name.slice("option.".length) }
        : { kind: "unavailable" };
    }
    if (name.startsWith("modal.")) {
      return availabilityOf("scope:form", scope)
        ? { kind: "unknownField", name: name.slice("modal.".length) }
        : { kind: "unavailable" };
    }
    const type = producerOf(name);
    return type ? { kind: "needsBlock", type } : { kind: "unavailable" };
  }

  private variableProblem(
    variableScope: Scope,
    name: string,
    scope: VariableScope,
  ): TokenProblem | null {
    if (!availabilityOf(`scope:${variableScope}`, scope)) {
      return { kind: "unavailable" };
    }
    if (variableScope === "local" && availabilityOf(`var:${name}`, scope)) {
      return null;
    }
    const written = this.flow.writtenNames(variableScope).has(name);
    if (!written) {
      return { kind: "neverSet", name };
    }
    return variableScope === "local" ? { kind: "setLater", name } : null;
  }

  private timingProblem(
    block: Blockly.Block,
    field: string,
    use: TextUse,
    text: string,
    name: string,
  ): TokenProblem | null {
    if (!isLate(name) || filledWhenSent(block, use)) {
      return null;
    }
    const alone = use === "id" && text.trim() === `{${name}}` && createdIdFor(field) === name;
    return alone ? null : { kind: "tooEarly" };
  }

  /** The available variable a misspelt one was likely meant to be. */
  private closest(name: string, scope: VariableScope): string | null {
    const wanted = name.toLowerCase().replace(/[^a-z]/g, "");
    let best: { token: string; distance: number } | null = null;
    for (const { token } of this.known(scope)) {
      const candidate = token.toLowerCase().replace(/[^a-z]/g, "");
      const distance = editDistance(wanted, candidate);
      if (
        distance <= Math.max(1, Math.floor(wanted.length / 4)) &&
        distance < (best?.distance ?? Infinity)
      ) {
        best = { token, distance };
      }
    }
    return best?.token ?? null;
  }
}

/** Blocks that read each letter of a text: they would take a secret's name for its value. */
const READS_LETTERS = new Set(["value_text_hash", "value_text_hmac"]);

/** Secrets are only filled in HTTP requests. A value in no block yet may go into one. */
function secretProblem(block: Blockly.Block): TokenProblem | null {
  let holder: Blockly.Block | null = block;
  while (holder?.outputConnection) {
    if (READS_LETTERS.has(holder.type)) return { kind: "secret" };
    holder = holder.getParent();
  }
  return !holder || holder.type.startsWith("flow_http_") ? null : { kind: "secret" };
}

/** A problem in the user's words, with how to fix it. */
export function problemMessage(
  token: string,
  problem: TokenProblem,
  text: AppCopy["editor"]["variables"]["problems"],
  locale: Locale,
): string {
  switch (problem.kind) {
    case "unknown":
      return text.unknown(token, problem.suggestion ?? "none");
    case "needsBlock":
      // Up to its first field, a block's words say what it does.
      return text.needsBlock(token, blockLabel(problem.type, locale).split("…", 1)[0].trim());
    case "unknownOption":
    case "unknownField":
    case "setLater":
    case "neverSet":
      return text[problem.kind](token, problem.name);
    default:
      return text[problem.kind](token);
  }
}

/** The spelling of a variable inside a text. */
export function variableToken(scope: Scope, name: string): string {
  return `{${PREFIX_OF_SCOPE.get(scope) ?? "var"}:${name}}`;
}

/** Blocks made to read what may be missing: an empty variable is what they look for. */
const EXPECTS_MISSING = new Set(["value_coalesce", "logic_is_empty", "logic_is_defined"]);

/** The variable a block reads without writing it between braces. */
function variableRead(block: Blockly.Block): string | null {
  switch (block.type) {
    case "variable_get":
      return EXPECTS_MISSING.has(block.getParent()?.type ?? "")
        ? null
        : variableToken(
            block.getFieldValue("SCOPE") as Scope,
            String(block.getFieldValue("NAME") ?? ""),
          );
    case "value_modal_field":
      return `{modal.${String(block.getFieldValue("ID") ?? "").trim()}}`;
    case "value_current_context":
      return CONTEXT_FIELDS[String(block.getFieldValue("FIELD"))] ?? null;
    case "logic_current_user_is_bot":
      return "{user.is_bot}";
    case "logic_current_channel_is_nsfw":
      return "{channel.nsfw}";
    default:
      return null;
  }
}

/** Every variable of the program that holds nothing where it is read. */
export function unavailableVariables(
  workspace: Blockly.Workspace,
  copy: AppCopy["editor"]["variables"]["problems"],
  locale: Locale,
): { blockId: string; message: string }[] {
  const texts = new TextVariables(workspace, locale);
  const found: { blockId: string; message: string }[] = [];
  for (const block of workspace.getAllBlocks(false)) {
    if (!block.isEnabled()) {
      continue;
    }
    const problems = new Map<string, TokenProblem>();
    const read = variableRead(block);
    const readProblem = read && texts.problemAt(block, read.slice(1, -1));
    if (readProblem) {
      problems.set(read, readProblem);
    }
    const fields = isPattern(block) ? [] : block.inputList.flatMap((input) => input.fieldRow);
    for (const field of fields) {
      const value: unknown = field.getValue();
      if (typeof value === "string" && field.name) {
        for (const { token, problem } of texts.read(block, field.name, value)) {
          if (problem) {
            problems.set(token, problem);
          }
        }
      }
    }
    for (const [token, problem] of problems) {
      found.push({ blockId: block.id, message: problemMessage(token, problem, copy, locale) });
    }
  }
  return found;
}

/** The text of a search pattern, where braces count repetitions. */
function isPattern(block: Blockly.Block): boolean {
  const parent = block.getParent();
  return parent !== null && parent.getInputWithBlock(block)?.name === "PATTERN";
}
