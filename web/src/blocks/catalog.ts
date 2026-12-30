import * as Blockly from "blockly";
import type { BlockCategorySlug } from "../data/blockCategories.ts";
import { BLOCK_DESCRIPTIONS_FR } from "../data/blockReference.fr.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { type Locale, SUPPORTED_LOCALES } from "../i18n/locales.ts";
import { type BlockStructure, blockArgs, blockStructures, starterWorkspace } from "./blocks.ts";
import { valueFits } from "./connections.ts";
import { appendBlock } from "./slotFields.ts";
import { lineText } from "./labelText.ts";
import { blockLines, optionLabel } from "./language/index.ts";
import { BLOCK_PLACES } from "./palette.ts";
import { paletteState } from "./toolbox.ts";
import { blockLocale } from "./wording.ts";
import { catalogText, inEachLocale, translated } from "../i18n/catalog.ts";
import { sayIn } from "../lib/say.ts";

export interface BlockCatalogEntry {
  type: string;
  category: BlockCategorySlug;
  colour: string;
  label: string;
  description: string;
  /** The block starts a run. */
  isTrigger: boolean;
  toolboxState: Blockly.serialization.blocks.State;
  searchText: string;
}

export interface WorkspaceBlockSummary {
  blockId: string;
  type: string;
  category: BlockCategorySlug;
  colour: string;
  label: string;
  isTrigger: boolean;
  disabled: boolean;
}

/** Builds display metadata shared by workspace search and the block inspector. */
export function describeWorkspaceBlock(block: Blockly.Block): WorkspaceBlockSummary {
  const place = BLOCK_PLACES.get(block.type);
  if (!place) {
    throw new Error(`Block "${block.type}" is missing from the palette`);
  }
  return {
    blockId: block.id,
    type: block.type,
    category: place.category,
    colour: place.colour,
    label: summarizeWorkspaceBlock(block),
    isTrigger: isTriggerBlock(block.type),
    disabled: !block.isEnabled(),
  };
}

const MANUALLY_DISABLED_REASON = "MANUALLY_DISABLED";

/**
 * What a block's name shows for its menus, their first choice in English, and for its switches,
 * nothing. Its other fields are typed in and show as "…".
 */
export function blockNameChoices(type: string): Record<string, string> {
  const [args] = blockArgs(structureOf(type));
  return Object.fromEntries(
    args.flatMap(({ name, type: kind, options }) => {
      const shown = kind === "field_checkbox" ? "" : options?.[0]?.[0];
      return name === undefined || shown === undefined ? [] : [[name, shown]];
    }),
  );
}

/** A block's text with "…" for what is typed in, and each menu's first choice. */
export function blockLabel(type: string, locale: Locale): string {
  const [line] = blockLines(type, locale);
  const choices = blockNameChoices(type);
  return lineText(line, (field) => {
    const choice = choices[field];
    return choice ? optionLabel(type, field, choice, locale) : (choice ?? "…");
  });
}

const structures = new Map(blockStructures.map((structure) => [structure.type, structure]));

function structureOf(type: string): BlockStructure {
  const structure = structures.get(type);
  if (!structure) {
    throw new Error(`Unknown block "${type}"`);
  }
  return structure;
}

function buildCatalog(locale: Locale): BlockCatalogEntry[] {
  const names = translated(BLOCK_REFERENCE_COPY, "blockReference", locale).categories;
  return [...BLOCK_PLACES].map(([type, { category, colour }]) => {
    const label = blockLabel(type, locale);
    const description = blockDescription(type, locale);
    return {
      type,
      category,
      colour,
      label,
      description,
      isTrigger: isTriggerBlock(type),
      toolboxState: paletteState(type, locale),
      searchText: [label, names[category].name, type.replace(/_/g, " "), type, description]
        // A block stays findable by its English name, which guides and videos use.
        .concat(locale === "en" ? [] : [blockLabel(type, "en"), structureOf(type).tooltip])
        .join(" ")
        .toLowerCase(),
    };
  });
}

/** What a block does, in one language. */
export function blockDescription(type: string, locale: Locale): string {
  const { tooltip } = structureOf(type);
  if (locale === "en") {
    return tooltip;
  }
  return locale === "fr"
    ? (BLOCK_DESCRIPTIONS_FR[type] ?? tooltip)
    : (catalogText(locale, "blockDescriptions", type) ?? tooltip);
}

const catalogs = inEachLocale(buildCatalog);

/** Every block of the palette, in the language blocks are defined in. */
export function getBlockCatalog(locale: Locale = blockLocale()): readonly BlockCatalogEntry[] {
  return catalogs(locale);
}

function scoreCatalogEntry(entry: BlockCatalogEntry, query: string, tokens: string[]): number {
  const label = entry.label.toLowerCase();
  const typeWords = entry.type.replace(/_/g, " ").toLowerCase();
  const category = translated(BLOCK_REFERENCE_COPY, "blockReference", blockLocale()).categories[
    entry.category
  ].name.toLowerCase();

  if (typeWords === query || label === query) {
    return 0;
  }
  if (label.startsWith(query) || typeWords.startsWith(query)) {
    return 1;
  }
  if (label.includes(query) || typeWords.includes(query)) {
    return 2;
  }
  if (category.includes(query)) {
    return 3;
  }
  if (tokens.every((token) => label.includes(token) || typeWords.includes(token))) {
    return 4;
  }
  return 5;
}

export function searchBlockCatalog(
  query: string,
  category?: BlockCategorySlug | null,
): BlockCatalogEntry[] {
  const normalized = query.trim().toLowerCase();
  const tokens = normalized ? normalized.split(/\s+/).filter(Boolean) : [];

  const filtered = getBlockCatalog().filter((entry) => {
    if (category && entry.category !== category) {
      return false;
    }
    return tokens.every((token) => entry.searchText.includes(token));
  });

  if (!normalized) {
    return filtered;
  }

  return filtered
    .map((entry, index) => ({
      entry,
      index,
      score: scoreCatalogEntry(entry, normalized, tokens),
    }))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((item) => item.entry);
}

/** The blocks named after what they handle, which says more than their first line. */
function blockSummaries(
  locale: Locale,
): Readonly<Record<string, (field: (name: string) => string) => string>> {
  const say = sayIn(locale);
  const named = (field: (name: string) => string, name: string) => ({ name: field(name) || "…" });
  return {
    user_command: (field) =>
      say("Member menu: {name}", "Menu de membre : {name}", named(field, "NAME")),
    message_command: (field) =>
      say("Message menu: {name}", "Menu de message : {name}", named(field, "NAME")),
    button_click: (field) => say("Button: {name}", "Bouton : {name}", named(field, "ID")),
    select_menu_trigger: (field) => say("Menu: {name}", "Menu : {name}", named(field, "ID")),
    modal_submit: (field) => say("Form: {name}", "Formulaire : {name}", named(field, "ID")),
    message_contains: (field) =>
      say('Message contains "{pattern}"', "Message contenant « {pattern} »", {
        pattern: field("PATTERN"),
      }),
    schedule: (field) =>
      say("Every {interval} {unit}", "Intervalle : {interval} {unit}", {
        interval: field("INTERVAL") || "1",
        unit: field("UNIT"),
      }),
    at_time: (field) => say("On date {name}", "À la date {name}", named(field, "TIMESTAMP")),
    calendar: (field) =>
      say("Calendar: {time}", "Calendrier : {time}", {
        time: `${field("HOUR")}:${field("MINUTE").padStart(2, "0")}`,
      }),
    rss_item: (field) =>
      say("New RSS item · {url}", "Nouvel article RSS · {url}", { url: field("URL") }),
    custom_event: (field) =>
      say("Custom event: {name}", "Événement personnalisé : {name}", named(field, "NAME")),
    webhook_received: (field) => say("Webhook: {name}", "Webhook : {name}", named(field, "NAME")),
    subflow_def: (field) => say("Subflow: {name}", "Sous-flux : {name}", named(field, "NAME")),
    subflow_call: (field) =>
      say("Run subflow: {name}", "Lancer le sous-flux : {name}", named(field, "NAME")),
  };
}

const MESSAGE_BLOCKS = new Set(["reply", "send_message", "reply_rich", "send_rich_message"]);

function summarizeWorkspaceBlock(block: Blockly.Block): string {
  const { type } = block;
  const locale = blockLocale();
  const field = (name: string) => {
    const found = block.getField(name);
    return (
      found instanceof Blockly.FieldDropdown ? found.getText() : String(found?.getValue() ?? "")
    ).trim();
  };
  if (type === "slash_command") {
    return `/${field("NAME") || "…"}`;
  }
  if (type === "slash_subcommand") {
    return `/${[field("COMMAND"), field("GROUP"), field("SUBCOMMAND")].filter(Boolean).join(" ")}`;
  }
  if (type === "autocomplete") {
    const command = [field("COMMAND"), field("GROUP"), field("SUBCOMMAND")].filter(Boolean);
    return `/${command.join(" ")} : ${field("OPTION") || "…"}`;
  }
  const summary = blockSummaries(locale)[type];
  if (summary) {
    return summary(field);
  }
  const label = blockLabel(type, locale);
  if (MESSAGE_BLOCKS.has(type)) {
    const base = label.replace(/…$/, "").trim();
    const content = field("CONTENT");
    return content ? `${base}: "${content.slice(0, 48)}"` : base;
  }
  const primary =
    field("NAME") ||
    field("ID") ||
    field("TITLE") ||
    field("LABEL") ||
    field("CONTENT") ||
    field("TEXT");
  return primary ? `${label} (${primary.slice(0, 36)})` : label;
}

export function isTriggerBlock(type: string): boolean {
  const category = BLOCK_PLACES.get(type)?.category;
  return (
    (category === "interactions" || category === "gateway-events") &&
    structureOf(type).previousStatement === undefined
  );
}

export function listWorkspaceBlocks(
  workspace: Blockly.Workspace,
  query = "",
): WorkspaceBlockSummary[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const items: WorkspaceBlockSummary[] = [];

  const categories = translated(BLOCK_REFERENCE_COPY, "blockReference", blockLocale()).categories;
  for (const block of workspace.getAllBlocks(true)) {
    if (block.isShadow()) {
      continue;
    }
    const item = describeWorkspaceBlock(block);
    const searchable =
      `${item.label} ${categories[item.category].name} ${item.type} ${item.type.replace(/_/g, " ")}`.toLowerCase();
    if (!tokens.every((token) => searchable.includes(token))) {
      continue;
    }
    items.push(item);
  }

  return items.sort((a, b) => Number(b.isTrigger) - Number(a.isTrigger));
}

function viewportInsertPosition(workspace: Blockly.Workspace): { x: number; y: number } {
  let x = 60;
  let y = 60;
  if (workspace instanceof Blockly.WorkspaceSvg) {
    const metrics = workspace.getMetricsManager().getViewMetrics(true);
    x = Math.round(metrics.left + Math.max(40, metrics.width * 0.25));
    y = Math.round(metrics.top + Math.max(40, metrics.height * 0.2));
  }
  const existing = workspace.getTopBlocks(false).map((block) => block.getRelativeToSurfaceXY());
  for (let i = 0; i < 8; i += 1) {
    const collision = existing.some((pos) => Math.abs(pos.x - x) < 28 && Math.abs(pos.y - y) < 28);
    if (!collision) {
      break;
    }
    x += 28;
    y += 28;
  }
  return { x, y };
}

function tryConnectNewBlock(
  workspace: Blockly.Workspace,
  newBlock: Blockly.Block,
  selected: Blockly.Block,
): boolean {
  const checker = workspace.connectionChecker;

  if (newBlock.previousConnection) {
    for (const input of selected.inputList) {
      const conn = input.connection;
      if (
        input.type === Blockly.inputs.inputTypes.STATEMENT &&
        conn &&
        checker.canConnect(conn, newBlock.previousConnection, false)
      ) {
        let tail = conn.targetBlock();
        if (!tail) {
          conn.connect(newBlock.previousConnection);
          return true;
        }
        while (tail.getNextBlock()) {
          tail = tail.getNextBlock()!;
        }
        if (
          tail.nextConnection &&
          checker.canConnect(tail.nextConnection, newBlock.previousConnection, false)
        ) {
          tail.nextConnection.connect(newBlock.previousConnection);
          return true;
        }
      }
    }

    if (
      selected.nextConnection &&
      checker.canConnect(selected.nextConnection, newBlock.previousConnection, false)
    ) {
      const existingNext = selected.nextConnection.targetConnection;
      if (existingNext && !newBlock.nextConnection) {
        return false;
      }
      selected.nextConnection.connect(newBlock.previousConnection);
      if (existingNext && newBlock.nextConnection) {
        newBlock.nextConnection.connect(existingNext);
      }
      return true;
    }
  }

  if (newBlock.outputConnection) {
    for (const input of selected.inputList) {
      const conn = input.connection;
      if (
        input.type === Blockly.inputs.inputTypes.VALUE &&
        conn &&
        // The field a slot starts with gives way to a block.
        (!conn.targetBlock() || conn.targetBlock()?.isShadow()) &&
        checker.canConnect(conn, newBlock.outputConnection, false) &&
        valueFits(conn, newBlock.outputConnection)
      ) {
        conn.connect(newBlock.outputConnection);
        return true;
      }
    }
  }

  return false;
}

/** Runs workspace changes as one Blockly event group, so a single undo reverts them all. */
export function runGrouped<T>(fn: () => T): T {
  const previousGroup = Blockly.Events.getGroup();
  if (!previousGroup) {
    Blockly.Events.setGroup(true);
  }
  try {
    return fn();
  } finally {
    if (!previousGroup) {
      Blockly.Events.setGroup(false);
    }
  }
}

function focusBlockIfSvg(workspace: Blockly.Workspace, block: Blockly.Block): void {
  if (block instanceof Blockly.BlockSvg) {
    block.select();
  }
  if (workspace instanceof Blockly.WorkspaceSvg) {
    workspace.centerOnBlock(block.id);
  }
}

export function insertBlockState(
  workspace: Blockly.Workspace,
  rawState: Blockly.serialization.blocks.State,
  targetBlock?: Blockly.Block | null,
): Blockly.Block {
  return runGrouped(() => {
    const state = structuredClone(rawState);
    const position = viewportInsertPosition(workspace);
    state.x = position.x;
    state.y = position.y;

    const newBlock = appendBlock(state, workspace);
    const selected = targetBlock !== undefined ? targetBlock : Blockly.common.getSelected();
    if (
      selected instanceof Blockly.Block &&
      selected.workspace === workspace &&
      !selected.isDisposed()
    ) {
      tryConnectNewBlock(workspace, newBlock, selected);
    }
    focusBlockIfSvg(workspace, newBlock);
    return newBlock;
  });
}

export function insertCatalogBlock(
  workspace: Blockly.Workspace,
  entry: BlockCatalogEntry,
  targetBlock?: Blockly.Block | null,
): Blockly.Block {
  return insertBlockState(workspace, entry.toolboxState, targetBlock);
}

function stripSerializedIds(state: Blockly.serialization.blocks.State): void {
  delete state.id;
  if (state.inputs) {
    for (const conn of Object.values(state.inputs)) {
      if (conn.block) {
        stripSerializedIds(conn.block);
      }
      if (conn.shadow) {
        stripSerializedIds(conn.shadow);
      }
    }
  }
  if (state.next?.block) {
    stripSerializedIds(state.next.block);
  }
  if (state.next?.shadow) {
    stripSerializedIds(state.next.shadow);
  }
}

export function duplicateSelectedBlock(
  workspace: Blockly.Workspace,
  targetBlock?: Blockly.Block | null,
): Blockly.Block | null {
  const selected = targetBlock !== undefined ? targetBlock : Blockly.common.getSelected();
  if (
    !(selected instanceof Blockly.Block) ||
    selected.workspace !== workspace ||
    !selected.isDuplicatable()
  ) {
    return null;
  }

  return runGrouped(() => {
    const saved = Blockly.serialization.blocks.save(selected, {
      addCoordinates: true,
      addInputBlocks: true,
      addNextBlocks: false,
      saveIds: false,
    });
    if (!saved) {
      return null;
    }
    stripSerializedIds(saved);
    saved.x = (saved.x ?? 40) + 28;
    saved.y = (saved.y ?? 40) + 28;

    const copy = Blockly.serialization.blocks.append(saved, workspace, { recordUndo: true });
    if (
      selected.getParent() &&
      selected.nextConnection &&
      copy.previousConnection &&
      workspace.connectionChecker.canConnect(
        selected.nextConnection,
        copy.previousConnection,
        false,
      )
    ) {
      const existingNext = selected.nextConnection.targetConnection;
      if (!existingNext || copy.nextConnection) {
        selected.nextConnection.connect(copy.previousConnection);
        if (existingNext && copy.nextConnection) {
          copy.nextConnection.connect(existingNext);
        }
      }
    }

    focusBlockIfSvg(workspace, copy);
    return copy;
  });
}

export function toggleSelectedBlockEnabled(
  workspace: Blockly.Workspace,
  targetBlock?: Blockly.Block | null,
): boolean {
  const selected = targetBlock !== undefined ? targetBlock : Blockly.common.getSelected();
  if (
    !(selected instanceof Blockly.Block) ||
    selected.workspace !== workspace ||
    !selected.isEditable()
  ) {
    return false;
  }

  return runGrouped(() => {
    selected.setDisabledReason(
      !selected.hasDisabledReason(MANUALLY_DISABLED_REASON),
      MANUALLY_DISABLED_REASON,
    );
    return true;
  });
}

function stripBlockPositionAndId(block: Record<string, unknown>): unknown {
  const clone: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(block)) {
    if (key === "id" || key === "x" || key === "y") {
      continue;
    }
    if (Array.isArray(val)) {
      clone[key] = val.map((item) =>
        item && typeof item === "object"
          ? stripBlockPositionAndId(item as Record<string, unknown>)
          : item,
      );
    } else if (val && typeof val === "object") {
      clone[key] = stripBlockPositionAndId(val as Record<string, unknown>);
    } else {
      clone[key] = val;
    }
  }
  if (
    (clone.type === "slash_command" ||
      clone.type === "user_command" ||
      clone.type === "message_command") &&
    clone.fields &&
    typeof clone.fields === "object"
  ) {
    const fields = clone.fields as Record<string, unknown>;
    if (fields.CONTEXTS === "guild") delete fields.CONTEXTS;
    if (fields.INSTALLATION === "guild_install") delete fields.INSTALLATION;
    if (fields.NSFW === "FALSE" || fields.NSFW === false) delete fields.NSFW;
  }
  return clone;
}

/** True when the workspace differs from an empty or untouched starter workspace. */
export function hasCustomWorkspaceBlocks(workspace: Blockly.Workspace): boolean {
  const topBlocks = workspace.getTopBlocks(false);
  if (topBlocks.length === 0) {
    return false;
  }
  const current = Blockly.serialization.workspaces.save(workspace) as {
    blocks?: { blocks?: Array<{ id?: string } & Record<string, unknown>> };
  };
  const actual = JSON.stringify((current.blocks?.blocks ?? []).map(stripBlockPositionAndId));
  // The editor may have opened in the other language.
  return SUPPORTED_LOCALES.every(
    (locale) =>
      JSON.stringify(starterWorkspace(locale).blocks.blocks.map(stripBlockPositionAndId)) !==
      actual,
  );
}
