/**
 * The languages of a bot: the main one, which its blocks are written in, and those its commands
 * are translated into. They are saved with the program, next to its blocks.
 */
import * as Blockly from "blockly";
import { DISCORD_LOCALES } from "../discord/discordLimits.ts";

export interface BotLanguages {
  /** The language of the texts on the blocks, or `null` until it is chosen. */
  main: string | null;
  /** The languages to translate into, in Discord's order. */
  targets: readonly string[];
}

/** The key of the languages in a saved program. */
export const LANGUAGES_KEY = "disblock_languages";

const LANGUAGES_CHANGE = "disblock_languages_change";
const NO_LANGUAGES: BotLanguages = { main: null, targets: [] };

const languagesOf = new WeakMap<Blockly.Workspace, BotLanguages>();

/** Keeps only what Discord knows, from any saved state. */
function readLanguages(state: unknown): BotLanguages {
  const { main, targets } = (state ?? {}) as { main?: unknown; targets?: unknown };
  const known = DISCORD_LOCALES.find((locale) => locale === main) ?? null;
  return {
    main: known,
    targets: Array.isArray(targets)
      ? DISCORD_LOCALES.filter((locale) => locale !== known && targets.includes(locale))
      : [],
  };
}

export function botLanguages(workspace: Blockly.Workspace): BotLanguages {
  return languagesOf.get(workspace) ?? NO_LANGUAGES;
}

/** A change of the bot's languages, so that it is saved and can be undone like any other. */
class LanguagesChange extends Blockly.Events.Abstract {
  override isBlank = false;
  override type = LANGUAGES_CHANGE;
  private readonly before: BotLanguages;
  private readonly after: BotLanguages;

  constructor(workspace: Blockly.Workspace, before: BotLanguages, after: BotLanguages) {
    super();
    this.workspaceId = workspace.id;
    this.before = before;
    this.after = after;
  }

  override run(forward: boolean): void {
    setBotLanguages(this.getEventWorkspace_(), forward ? this.after : this.before);
  }
}

export function setBotLanguages(workspace: Blockly.Workspace, languages: BotLanguages): void {
  const before = botLanguages(workspace);
  const after = readLanguages(languages);
  if (JSON.stringify(before) === JSON.stringify(after)) {
    return;
  }
  languagesOf.set(workspace, after);
  Blockly.Events.fire(new LanguagesChange(workspace, before, after));
}

let registered = false;

/** Makes Blockly save and load the languages with the blocks. */
export function registerBotLanguages(): void {
  if (registered) {
    return;
  }
  registered = true;
  Blockly.serialization.registry.register(LANGUAGES_KEY, {
    // Before the blocks, which show the languages they are translated into.
    priority: Blockly.serialization.priorities.BLOCKS + 1,
    save: (workspace) => {
      const languages = botLanguages(workspace);
      return languages.main || languages.targets.length > 0 ? languages : null;
    },
    load: (state, workspace) => {
      languagesOf.set(workspace, readLanguages(state));
    },
    clear: (workspace) => {
      languagesOf.delete(workspace);
    },
  });
}
