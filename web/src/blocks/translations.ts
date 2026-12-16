/**
 * The translations of a bot's commands. Each block keeps those of its own texts, so they follow
 * it when it is copied, deleted, undone or saved. This is the one place that knows which texts
 * Discord translates, what it accepts for each, and how they are laid out command by command.
 */
import * as Blockly from "blockly";
import { DISCORD_LIMITS, DISCORD_LOCALES } from "../discord/discordLimits.ts";
import type { AppCopy } from "../lib/i18nCopy.ts";
import type { Localizations } from "../types.ts";
import { botLanguages, setBotLanguages } from "./botLanguages.ts";
import { TRANSLATIONS_MUTATOR } from "./definitions/shared.ts";

type BlockState = Blockly.serialization.blocks.State;

/** A text of a block Discord can translate. */
export type TextPart = "command" | "group" | "name" | "description";

/** What Discord accepts for a text. */
export type TextRule = "command_name" | "menu_name" | "description" | "choice_name";

/** What a text is, for the person translating it. */
export type TextRole =
  | "command"
  | "group"
  | "subcommand"
  | "menu"
  | "description"
  | "option"
  | "option_description"
  | "choice";

export type BlockTranslations = Partial<Record<TextPart, Localizations>>;

interface PartSpec {
  field: string;
  role: TextRole;
  rule: TextRule;
}

const COMMAND_DESCRIPTION: PartSpec = {
  field: "DESCRIPTION",
  role: "description",
  rule: "description",
};
const MENU_NAME: PartSpec = { field: "NAME", role: "menu", rule: "menu_name" };

const PARTS: Readonly<Record<string, Partial<Record<TextPart, PartSpec>>>> = {
  slash_command: {
    name: { field: "NAME", role: "command", rule: "command_name" },
    description: COMMAND_DESCRIPTION,
  },
  slash_subcommand: {
    command: { field: "COMMAND", role: "command", rule: "command_name" },
    group: { field: "GROUP", role: "group", rule: "command_name" },
    name: { field: "SUBCOMMAND", role: "subcommand", rule: "command_name" },
    description: COMMAND_DESCRIPTION,
  },
  user_command: { name: MENU_NAME },
  message_command: { name: MENU_NAME },
  command_option: {
    name: { field: "NAME", role: "option", rule: "command_name" },
    description: { field: "DESCRIPTION", role: "option_description", rule: "description" },
  },
  command_option_choice: { name: { field: "NAME", role: "choice", rule: "choice_name" } },
};

const MAX_LENGTH: Readonly<Record<TextRule, number>> = {
  command_name: DISCORD_LIMITS.MAX_NAME_LEN,
  menu_name: DISCORD_LIMITS.MAX_NAME_LEN,
  description: DISCORD_LIMITS.MAX_DESCRIPTION_LEN,
  choice_name: DISCORD_LIMITS.MAX_CHOICE_NAME_LEN,
};

/** The characters Discord accepts in a translated slash command name. */
const LOCALIZED_COMMAND_NAME = /^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]+$/u;

export type TranslationProblem =
  | { kind: "empty" }
  | { kind: "too_long"; length: number; max: number }
  | { kind: "characters" };

/** Why Discord would refuse a translation, or `null` when it takes it. */
export function translationProblem(rule: TextRule, text: string): TranslationProblem | null {
  if (!text.trim()) {
    return { kind: "empty" };
  }
  const length = Array.from(text).length;
  const max = MAX_LENGTH[rule];
  if (length > max) {
    return { kind: "too_long", length, max };
  }
  if (
    rule === "command_name" &&
    !(LOCALIZED_COMMAND_NAME.test(text) && text.toLowerCase() === text)
  ) {
    return { kind: "characters" };
  }
  return null;
}

/** A problem in words, in the app's language. */
export function translationProblemText(
  problem: TranslationProblem,
  { problems }: AppCopy["editor"]["translations"],
): string {
  switch (problem.kind) {
    case "empty":
      return problems.empty;
    case "too_long":
      return problems.tooLong(problem.length, problem.max);
    case "characters":
      return problems.characters;
  }
}

/** Command names are typed as their block's name field takes them: lowercase, `-` for a space. */
export function typedTranslation(rule: TextRule, text: string): string {
  return rule === "command_name" ? text.toLowerCase().replace(/\s+/g, "-") : text;
}

// What a block keeps.

interface TranslatedBlock extends Blockly.Block {
  translations_: BlockTranslations;
  saveExtraState(): { translations: BlockTranslations } | null;
}

function readLocalizations(value: unknown): Localizations {
  return value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === "string" && entry[1].trim() !== "",
        ),
      )
    : {};
}

/** The translations a block of this type can hold, read from any saved state. */
function readTranslations(type: string, state: unknown): BlockTranslations {
  const saved = (state as { translations?: Record<string, unknown> } | null)?.translations;
  const translations: BlockTranslations = {};
  for (const part of Object.keys(PARTS[type] ?? {}) as TextPart[]) {
    const localizations = readLocalizations(saved?.[part]);
    if (Object.keys(localizations).length > 0) {
      translations[part] = localizations;
    }
  }
  return translations;
}

const mixin = {
  translations_: {} as BlockTranslations,

  saveExtraState(this: TranslatedBlock): { translations: BlockTranslations } | null {
    return Object.keys(this.translations_).length > 0 ? { translations: this.translations_ } : null;
  },

  loadExtraState(this: TranslatedBlock, state: unknown): void {
    this.translations_ = readTranslations(this.type, state);
  },
};

export function registerTranslations(): void {
  if (!Blockly.Extensions.isRegistered(TRANSLATIONS_MUTATOR)) {
    Blockly.Extensions.registerMutator(TRANSLATIONS_MUTATOR, { ...mixin });
  }
}

function keptTranslations(block: Blockly.Block, part: TextPart): Localizations {
  return (block as TranslatedBlock).translations_?.[part] ?? {};
}

/**
 * The translations of one text of a block. One into the main language is set aside while it is
 * the main one: there, the text of the block is what counts.
 */
export function blockTranslations(block: Blockly.Block, part: TextPart): Localizations {
  const { main } = botLanguages(block.workspace);
  return Object.fromEntries(
    Object.entries(keptTranslations(block, part)).filter(([locale]) => locale !== main),
  );
}

function setBlockTranslation(
  block: Blockly.Block,
  part: TextPart,
  locale: string,
  text: string,
): void {
  const translated = block as TranslatedBlock;
  const { [locale]: previous, ...others } = keptTranslations(block, part);
  if ((previous ?? "") === text) {
    return;
  }
  const before = JSON.stringify(translated.saveExtraState() ?? {});
  const localizations = text.trim() ? { ...others, [locale]: text } : others;
  translated.translations_ = readTranslations(block.type, {
    translations: { ...translated.translations_, [part]: localizations },
  });
  Blockly.Events.fire(
    new (Blockly.Events.get(Blockly.Events.BLOCK_CHANGE))(
      block,
      "mutation",
      null,
      before,
      JSON.stringify(translated.saveExtraState() ?? {}),
    ),
  );
}

/**
 * Moves the translations commands used to keep as JSON, in two fields of the block, to where
 * blocks keep them now.
 */
export function withMovedTranslations(state: BlockState): BlockState {
  const { NAME_LOCALIZATIONS, DESCRIPTION_LOCALIZATIONS, ...fields } = state.fields ?? {};
  if (NAME_LOCALIZATIONS === undefined && DESCRIPTION_LOCALIZATIONS === undefined) {
    return state;
  }
  const parse = (json: unknown): unknown => {
    try {
      return typeof json === "string" ? JSON.parse(json) : {};
    } catch {
      return {};
    }
  };
  const translations = readTranslations(state.type, {
    translations: {
      name: parse(NAME_LOCALIZATIONS),
      description: parse(DESCRIPTION_LOCALIZATIONS),
    },
  });
  return {
    ...state,
    fields,
    ...(Object.keys(translations).length > 0 ? { extraState: { translations } } : {}),
  };
}

// The texts of a workspace's commands.

export interface TranslatableText {
  key: string;
  part: TextPart;
  role: TextRole;
  rule: TextRule;
  /** What members read in a language with no translation. */
  original: string;
  localizations: Localizations;
  /** The blocks that hold this text: several for a name subcommands share. */
  blocks: Blockly.Block[];
  /** Texts of one set are shown side by side, so each needs its own name. */
  set: string;
}

/** Some texts of a command, under the subcommand they belong to. */
export interface TextGroup {
  key: string;
  /** The subcommand as members type it, or `null` for the command itself. */
  title: string | null;
  texts: TranslatableText[];
}

export interface TranslatableCommand {
  key: string;
  kind: "slash" | "user_menu" | "message_menu";
  /** The name in the bot's own language. */
  name: string;
  blockIds: string[];
  groups: TextGroup[];
}

function textOf(block: Blockly.Block, part: TextPart, set: string): TranslatableText | null {
  const spec = PARTS[block.type]?.[part];
  const original = spec ? String(block.getFieldValue(spec.field) ?? "") : "";
  return spec && original.trim()
    ? {
        key: `${block.id}:${part}`,
        part,
        role: spec.role,
        rule: spec.rule,
        original,
        localizations: blockTranslations(block, part),
        blocks: [block],
        set,
      }
    : null;
}

function textsOf(block: Blockly.Block, parts: readonly TextPart[], set: string) {
  return parts.flatMap((part) => textOf(block, part, set) ?? []);
}

/** The enabled blocks of a statement input, in order. */
function stack(block: Blockly.Block, input: string): Blockly.Block[] {
  const blocks: Blockly.Block[] = [];
  for (
    let current = block.getInput(input) ? block.getInputTargetBlock(input) : null;
    current;
    current = current.getNextBlock()
  ) {
    if (current.isEnabled()) {
      blocks.push(current);
    }
  }
  return blocks;
}

function optionTexts(command: Blockly.Block): TranslatableText[] {
  return stack(command, "OPTIONS").flatMap((option) => [
    ...textsOf(option, ["name", "description"], `options:${command.id}`),
    ...stack(option, "CHOICES").flatMap((choice) =>
      textsOf(choice, ["name"], `choices:${option.id}`),
    ),
  ]);
}

/** Joins the same text held by several blocks; the first translation of a language counts. */
function shared(texts: TranslatableText[]): TranslatableText[] {
  const byOriginal = new Map<string, TranslatableText>();
  for (const text of texts) {
    const known = byOriginal.get(text.original);
    if (known) {
      known.blocks.push(...text.blocks);
      known.localizations = { ...text.localizations, ...known.localizations };
    } else {
      byOriginal.set(text.original, { ...text });
    }
  }
  return [...byOriginal.values()];
}

const COMMAND_KINDS: Readonly<Record<string, TranslatableCommand["kind"]>> = {
  slash_command: "slash",
  slash_subcommand: "slash",
  user_command: "user_menu",
  message_command: "message_menu",
};

/** Every command of a workspace with its texts; subcommands are gathered under theirs. */
export function listTranslatableCommands(workspace: Blockly.Workspace): TranslatableCommand[] {
  const commands: TranslatableCommand[] = [];
  const parents = new Map<string, Blockly.Block[]>();
  for (const block of workspace.getTopBlocks(true)) {
    const kind = COMMAND_KINDS[block.type];
    if (!kind || !block.isEnabled()) {
      continue;
    }
    if (block.type === "slash_subcommand") {
      const name = String(block.getFieldValue("COMMAND"));
      const siblings = parents.get(name);
      if (siblings) {
        siblings.push(block);
        continue;
      }
      const blocks = [block];
      parents.set(name, blocks);
      commands.push({ key: `command:${name}`, kind, name, blockIds: [], groups: [] });
      continue;
    }
    commands.push({
      key: block.id,
      kind,
      name: String(block.getFieldValue("NAME")),
      blockIds: [block.id],
      groups: [
        {
          key: block.id,
          title: null,
          texts: [...textsOf(block, ["name", "description"], kind), ...optionTexts(block)],
        },
      ],
    });
  }
  for (const command of commands) {
    const blocks = parents.get(command.name);
    if (command.key !== `command:${command.name}` || !blocks) {
      continue;
    }
    command.blockIds = blocks.map((block) => block.id);
    command.groups = [
      {
        key: command.key,
        title: null,
        texts: [
          ...shared(blocks.flatMap((block) => textsOf(block, ["command"], "slash"))),
          ...shared(blocks.flatMap((block) => textsOf(block, ["group"], command.key))),
        ],
      },
      ...blocks.map((block) => {
        const group = String(block.getFieldValue("GROUP")).trim();
        return {
          key: block.id,
          title: `/${[command.name, group, block.getFieldValue("SUBCOMMAND")].filter(Boolean).join(" ")}`,
          texts: [
            ...textsOf(block, ["name", "description"], `${command.key}:${group}`),
            ...optionTexts(block),
          ],
        };
      }),
    ];
  }
  return commands;
}

/** The texts of one command block, with those of its options. */
export function commandBlockTexts(block: Blockly.Block): TranslatableText[] {
  return [
    ...textsOf(block, ["command", "group", "name", "description"], block.id),
    ...optionTexts(block),
  ];
}

/** The languages some texts are translated into, in Discord's order. */
export function translatedLocales(texts: readonly TranslatableText[]): string[] {
  const used = new Set(texts.flatMap((text) => Object.keys(text.localizations)));
  return [
    ...DISCORD_LOCALES.filter((locale) => used.has(locale)),
    ...[...used].filter((locale) => !DISCORD_LOCALES.includes(locale)),
  ];
}

/**
 * The languages a workspace's commands are translated into: those chosen for the bot, and those
 * some texts hold a translation for.
 */
export function targetLocales(
  workspace: Blockly.Workspace,
  texts: readonly TranslatableText[],
): string[] {
  const { targets } = botLanguages(workspace);
  const used = translatedLocales(texts);
  return [
    ...DISCORD_LOCALES.filter((locale) => targets.includes(locale) || used.includes(locale)),
    ...used.filter((locale) => !DISCORD_LOCALES.includes(locale)),
  ];
}

export function addTargetLocale(workspace: Blockly.Workspace, locale: string): void {
  const { main, targets } = botLanguages(workspace);
  setBotLanguages(workspace, { main, targets: [...targets, locale] });
}

/** How many texts hold a translation into each language, those set aside included. */
function keptLocales(workspace: Blockly.Workspace): Map<string, number> {
  const counts = new Map<string, number>();
  for (const command of listTranslatableCommands(workspace)) {
    for (const { blocks, part } of command.groups.flatMap((group) => group.texts)) {
      const locales = blocks.flatMap((block) => Object.keys(keptTranslations(block, part)));
      for (const locale of new Set(locales)) {
        counts.set(locale, (counts.get(locale) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/**
 * Sets the language the blocks are written in. The languages some commands were already
 * translated into become the bot's; the former main language does not become a translation.
 */
export function setMainLocale(workspace: Blockly.Workspace, main: string): void {
  const { targets } = botLanguages(workspace);
  setBotLanguages(workspace, {
    main,
    targets: [...targets, ...keptLocales(workspace).keys()],
  });
}

/** How many translations are set aside, being into the main language. */
export function countSetAside(workspace: Blockly.Workspace): number {
  const { main } = botLanguages(workspace);
  return main ? (keptLocales(workspace).get(main) ?? 0) : 0;
}

export function countMissing(texts: readonly TranslatableText[], locale: string): number {
  return texts.filter((text) => !text.localizations[locale]).length;
}

/** The names that read the same as another one next to them, in one language. */
export function clashingTexts(texts: readonly TranslatableText[], locale: string): Set<string> {
  const seen = new Map<string, TranslatableText[]>();
  for (const text of texts) {
    if (text.rule !== "description") {
      const shown = `${text.set}\0${(text.localizations[locale] ?? text.original).trim()}`;
      seen.set(shown, [...(seen.get(shown) ?? []), text]);
    }
  }
  return new Set(
    [...seen.values()]
      .filter(
        (same) =>
          same.length > 1 &&
          // Two originals that are the same are reported on their own.
          new Set(same.map((text) => text.original)).size > 1,
      )
      .flatMap((same) => same.filter((text) => text.localizations[locale]).map(({ key }) => key)),
  );
}

/** Writes one translation in every block that holds the text; an empty one removes it. */
export function translateText(
  text: TranslatableText,
  locale: string,
  translation: string,
  undoGroup: string,
): void {
  const outer = Blockly.Events.getGroup();
  Blockly.Events.setGroup(undoGroup);
  try {
    for (const block of text.blocks) {
      setBlockTranslation(block, text.part, locale, translation);
    }
  } finally {
    Blockly.Events.setGroup(outer);
  }
}

/** Stops translating into a language: its translations go too, as one step to undo. */
export function removeTargetLocale(workspace: Blockly.Workspace, locale: string): void {
  const outer = Blockly.Events.getGroup();
  const undoGroup = Blockly.utils.idGenerator.genUid();
  Blockly.Events.setGroup(undoGroup);
  try {
    for (const command of listTranslatableCommands(workspace)) {
      for (const text of command.groups.flatMap((group) => group.texts)) {
        translateText(text, locale, "", undoGroup);
      }
    }
    const { main, targets } = botLanguages(workspace);
    setBotLanguages(workspace, { main, targets: targets.filter((entry) => entry !== locale) });
  } finally {
    Blockly.Events.setGroup(outer);
  }
}

// Names of languages.

/** Where the name of Discord's language says more than the one of its code. */
const DISPLAY_CODES: Readonly<Record<string, string>> = {
  "sv-SE": "sv",
  "zh-CN": "zh-Hans",
  "zh-TW": "zh-Hant",
};

/** A Discord language as it is called in the app's: "français", "French". */
export function languageName(locale: string, appLocale: string): string {
  try {
    return (
      new Intl.DisplayNames([appLocale], { type: "language" }).of(
        DISPLAY_CODES[locale] ?? locale,
      ) ?? locale
    );
  } catch {
    return locale;
  }
}
