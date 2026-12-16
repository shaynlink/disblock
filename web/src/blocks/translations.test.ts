import * as Blockly from "blockly";
import { describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { botLanguages } from "./botLanguages.ts";
import { generateProgram } from "./generate.ts";
import { loadProgram } from "./slotFields.ts";
import {
  type TranslatableText,
  clashingTexts,
  countMissing,
  countSetAside,
  languageName,
  listTranslatableCommands,
  addTargetLocale,
  removeTargetLocale,
  setMainLocale,
  targetLocales,
  translateText,
  translatedLocales,
  translationProblem,
  typedTranslation,
} from "./translations.ts";
import { translationsSummary } from "./translationsField.ts";

const ACTIONS = { block: { type: "reply", fields: { CONTENT: "ok" } } };

function workspaceOf(...blocks: object[]): Blockly.Workspace {
  registerBlocks();
  const workspace = new Blockly.Workspace();
  loadProgram({ blocks: { languageVersion: 0, blocks } }, workspace);
  workspace.clearUndo();
  return workspace;
}

function option(name: string, extra: object = {}) {
  return {
    type: "command_option",
    id: name,
    fields: { NAME: name, DESCRIPTION: `The ${name}`, KIND: "string" },
    ...extra,
  };
}

const warn = {
  type: "slash_command",
  id: "warn",
  fields: { NAME: "warn", DESCRIPTION: "Warn a member" },
  inputs: {
    OPTIONS: {
      block: option("reason", {
        inputs: {
          CHOICES: {
            block: {
              type: "command_option_choice",
              id: "spam",
              fields: { NAME: "Spam", VALUE: "spam" },
            },
          },
        },
        next: { block: option("note") },
      }),
    },
    ACTIONS,
  },
};

function subcommand(name: string, extraState?: object) {
  return {
    type: "slash_subcommand",
    id: name,
    fields: { COMMAND: "admin", GROUP: "member", SUBCOMMAND: name, DESCRIPTION: `To ${name}` },
    inputs: { ACTIONS },
    ...(extraState ? { extraState } : {}),
  };
}

function allTexts(workspace: Blockly.Workspace): TranslatableText[] {
  return listTranslatableCommands(workspace).flatMap((command) =>
    command.groups.flatMap((group) => group.texts),
  );
}

function translate(workspace: Blockly.Workspace, original: string, text: string, group = "g") {
  const found = allTexts(workspace).find((entry) => entry.original === original);
  if (!found) {
    throw new Error(`No text "${original}"`);
  }
  translateText(found, "fr", text, group);
}

/** Blockly queues the events undo is made of. */
const flushEvents = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("command translations", () => {
  it("lists every text of a command, options and choices included", () => {
    const [command] = listTranslatableCommands(workspaceOf(warn));
    expect(command).toMatchObject({ kind: "slash", name: "warn", blockIds: ["warn"] });
    expect(command.groups[0].texts.map(({ role, original }) => [role, original])).toEqual([
      ["command", "warn"],
      ["description", "Warn a member"],
      ["option", "reason"],
      ["option_description", "The reason"],
      ["choice", "Spam"],
      ["option", "note"],
      ["option_description", "The note"],
    ]);
  });

  it("puts each translation in the program", () => {
    const workspace = workspaceOf(warn);
    translate(workspace, "warn", "avertir");
    translate(workspace, "reason", "raison");
    translate(workspace, "The reason", "Pourquoi");
    translate(workspace, "Spam", "Pourriel");
    expect(generateProgram(workspace).handlers[0].trigger).toMatchObject({
      name_localizations: { fr: "avertir" },
      options: [
        {
          name_localizations: { fr: "raison" },
          description_localizations: { fr: "Pourquoi" },
          choices: [{ name_localizations: { fr: "Pourriel" } }],
        },
        { name: "note" },
      ],
    });
    translate(workspace, "warn", "");
    expect(generateProgram(workspace).handlers[0].trigger).not.toHaveProperty("name_localizations");
  });

  it("gathers the subcommands of a command and shares the names they have in common", () => {
    const workspace = workspaceOf(subcommand("warn"), subcommand("kick"));
    const commands = listTranslatableCommands(workspace);
    expect(commands).toHaveLength(1);
    expect(commands[0].groups.map(({ title }) => title)).toEqual([
      null,
      "/admin member warn",
      "/admin member kick",
    ]);
    expect(commands[0].groups[0].texts.map(({ original }) => original)).toEqual([
      "admin",
      "member",
    ]);

    translate(workspace, "admin", "gestion");
    translate(workspace, "member", "membre");
    translate(workspace, "kick", "expulser");
    const [first, second] = generateProgram(workspace).handlers.map(({ trigger }) => trigger);
    const common = {
      command_localizations: { fr: "gestion" },
      group_localizations: { fr: "membre" },
    };
    expect(first).toMatchObject(common);
    expect(second).toMatchObject({ ...common, name_localizations: { fr: "expulser" } });
    expect(first).not.toHaveProperty("name_localizations");
  });

  it("survives a save, and undoes what was typed in one go", async () => {
    const workspace = workspaceOf(warn);
    translate(workspace, "warn", "aver", "typing");
    translate(workspace, "warn", "avertir", "typing");
    await flushEvents();
    const reloaded = new Blockly.Workspace();
    loadProgram(Blockly.serialization.workspaces.save(workspace), reloaded);
    expect(translatedLocales(allTexts(reloaded))).toEqual(["fr"]);

    workspace.undo(false);
    expect(translatedLocales(allTexts(workspace))).toEqual([]);
    workspace.undo(true);
    expect(allTexts(workspace)[0].localizations).toEqual({ fr: "avertir" });
  });

  it("removes a language everywhere in one step", async () => {
    const workspace = workspaceOf(warn);
    translate(workspace, "warn", "avertir", "a");
    translate(workspace, "reason", "raison", "b");
    await flushEvents();
    removeTargetLocale(workspace, "fr");
    await flushEvents();
    expect(translatedLocales(allTexts(workspace))).toEqual([]);
    workspace.undo(false);
    expect(countMissing(allTexts(workspace), "fr")).toBe(5);
  });

  it("reads the translations commands used to keep as JSON", () => {
    const old = (name: string) => ({
      ...warn,
      fields: {
        ...warn.fields,
        NAME_LOCALIZATIONS: name,
        DESCRIPTION_LOCALIZATIONS: '{"de": "Verwarnen"}',
      },
    });
    const workspace = workspaceOf(old('{"fr": "avertir"}'));
    expect(generateProgram(workspace).handlers[0].trigger).toMatchObject({
      name_localizations: { fr: "avertir" },
      description_localizations: { de: "Verwarnen" },
    });
    expect(translatedLocales(allTexts(workspaceOf(old("{not json"))))).toEqual(["de"]);
  });

  it("sums up the languages on the block", () => {
    const workspace = workspaceOf(warn);
    const block = workspace.getBlockById("warn");
    if (!block) {
      throw new Error("No command block");
    }
    expect(translationsSummary(block, "fr")).toBe("ajouter…");
    translate(workspace, "warn", "avertir");
    expect(translationsSummary(block, "fr")).toBe("français · 6 à traduire");
    expect(translationsSummary(block, "en")).toBe("French · 6 missing");
  });

  it("keeps the bot's languages with its program, and undoes a change of them", async () => {
    const workspace = workspaceOf(warn);
    translate(workspace, "warn", "warnen-fr");
    setMainLocale(workspace, "en-US");
    addTargetLocale(workspace, "de");
    // The language already in use is adopted; Discord's order is kept.
    expect(botLanguages(workspace)).toEqual({ main: "en-US", targets: ["de", "fr"] });
    await flushEvents();

    const reloaded = workspaceOf();
    loadProgram(Blockly.serialization.workspaces.save(workspace), reloaded);
    expect(botLanguages(reloaded)).toEqual({ main: "en-US", targets: ["de", "fr"] });

    workspace.undo(false);
    expect(botLanguages(workspace).targets).toEqual(["fr"]);
    workspace.undo(true);
    expect(botLanguages(workspace).targets).toEqual(["de", "fr"]);

    await flushEvents();
    removeTargetLocale(workspace, "fr");
    expect(targetLocales(workspace, allTexts(workspace))).toEqual(["de"]);
    await flushEvents();
    workspace.undo(false);
    expect(botLanguages(workspace).targets).toEqual(["de", "fr"]);
    expect(allTexts(workspace)[0].localizations).toEqual({ fr: "warnen-fr" });
  });

  it("shows the languages of the bot on a command with no translation", () => {
    const workspace = workspaceOf(warn);
    setMainLocale(workspace, "en-US");
    addTargetLocale(workspace, "fr");
    const block = workspace.getBlockById("warn");
    expect(block && translationsSummary(block, "fr")).toBe("français · 7 à traduire");
  });

  it("sets the translations into the main language aside without losing them", () => {
    const workspace = workspaceOf(warn);
    translate(workspace, "warn", "avertir");
    setMainLocale(workspace, "fr");
    expect(targetLocales(workspace, allTexts(workspace))).toEqual([]);
    expect(countSetAside(workspace)).toBe(1);
    expect(generateProgram(workspace).handlers[0].trigger).not.toHaveProperty("name_localizations");
    setMainLocale(workspace, "en-US");
    expect(botLanguages(workspace).targets).toEqual(["fr"]);
    expect(countSetAside(workspace)).toBe(0);
    expect(generateProgram(workspace).handlers[0].trigger).toMatchObject({
      name_localizations: { fr: "avertir" },
    });
  });

  it("drops the languages Discord does not have from a saved program", () => {
    registerBlocks();
    const workspace = new Blockly.Workspace();
    loadProgram(
      {
        blocks: { languageVersion: 0, blocks: [] },
        disblock_languages: { main: "xx", targets: ["fr", "fr", "klingon", 3] },
      },
      workspace,
    );
    expect(botLanguages(workspace)).toEqual({ main: null, targets: ["fr"] });
  });

  it("knows what Discord accepts for each text", () => {
    expect(translationProblem("command_name", "avertir")).toBeNull();
    expect(translationProblem("command_name", "खोलें")).toBeNull();
    expect(translationProblem("command_name", "avertir!")).toEqual({ kind: "characters" });
    expect(translationProblem("command_name", "Avertir")).toEqual({ kind: "characters" });
    expect(translationProblem("menu_name", "Avertir ce membre")).toBeNull();
    expect(translationProblem("description", "é".repeat(101))).toEqual({
      kind: "too_long",
      length: 101,
      max: 100,
    });
    expect(translationProblem("choice_name", "  ")).toEqual({ kind: "empty" });
    expect(typedTranslation("command_name", "Voir le profil")).toBe("voir-le-profil");
    expect(typedTranslation("description", "Voir le profil")).toBe("Voir le profil");
  });

  it("finds the names that read the same in a language", () => {
    const workspace = workspaceOf(warn);
    translate(workspace, "reason", "note");
    const texts = allTexts(workspace);
    expect(clashingTexts(texts, "fr")).toEqual(new Set(["reason:name"]));
    expect(clashingTexts(texts, "de")).toEqual(new Set());
  });

  it("names languages in the app's language", () => {
    expect(languageName("fr", "en")).toBe("French");
    expect(languageName("zh-CN", "fr")).toBe("chinois simplifié");
    expect(languageName("not a locale", "fr")).toBe("not a locale");
  });
});
