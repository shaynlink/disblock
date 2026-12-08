import * as Blockly from "blockly";
import { blockDefinitions, starterWorkspace } from "./blocks.ts";
import { toolbox } from "./toolbox.ts";

export interface BlockCatalogEntry {
  type: string;
  category: string;
  colour: string;
  label: string;
  description: string;
  toolboxState: Blockly.serialization.blocks.State;
  searchText: string;
}

export interface WorkspaceBlockSummary {
  blockId: string;
  type: string;
  category: string;
  colour: string;
  label: string;
  isTrigger: boolean;
  disabled: boolean;
}

/** Builds display metadata shared by workspace search and the block inspector. */
export function describeWorkspaceBlock(block: Blockly.Block): WorkspaceBlockSummary {
  const meta = categoryByType.get(block.type) ?? {
    category: "Blocks",
    colour: "#64748b",
  };
  return {
    blockId: block.id,
    type: block.type,
    category: meta.category,
    colour: meta.colour,
    label: summarizeWorkspaceBlock(block),
    isTrigger: meta.category === "Interactions" || meta.category === "Gateway Events",
    disabled: !block.isEnabled(),
  };
}

const MANUALLY_DISABLED_REASON = "MANUALLY_DISABLED";

interface RawDefinition {
  type: string;
  message0?: string;
  args0?: ReadonlyArray<{
    type?: string;
    name?: string;
    options?: ReadonlyArray<readonly [string, string]>;
  }>;
  tooltip?: string;
  colour?: string;
}

interface ToolboxCategory {
  kind?: string;
  name?: string;
  colour?: string;
  contents?: ReadonlyArray<{
    kind?: string;
    type?: string;
    fields?: Record<string, unknown>;
    inputs?: Record<string, Blockly.serialization.blocks.ConnectionState>;
    next?: Blockly.serialization.blocks.ConnectionState;
  }>;
}

function formatBlockLabel(def: RawDefinition | undefined, fallbackType: string): string {
  if (!def?.message0) {
    return fallbackType.replace(/_/g, " ");
  }
  const args = def.args0 ?? [];
  // `%%` is Blockly's escape for a literal percent sign.
  const formatted = def.message0.replace(/%(%|\d+)/g, (_match, rawIndex: string) => {
    if (rawIndex === "%") {
      return "%";
    }
    const index = Number(rawIndex) - 1;
    const arg = args[index];
    if (!arg) {
      return "…";
    }
    if (arg.type === "field_dropdown" && Array.isArray(arg.options) && arg.options.length > 0) {
      return String(arg.options[0][0]);
    }
    if (arg.type === "field_checkbox") {
      return "";
    }
    return "…";
  });
  return formatted.replace(/\s+/g, " ").trim();
}

function cleanDescription(tooltip: string | undefined): string {
  if (!tooltip) {
    return "";
  }
  return tooltip.replace(/\s*Placeholders:\s*\{[\s\S]*$/, "").trim();
}

const definitionByType = new Map<string, RawDefinition>(
  (blockDefinitions as ReadonlyArray<RawDefinition>).map((def) => [def.type, def]),
);

const catalogEntries: BlockCatalogEntry[] = [];
const categoryByType = new Map<string, { category: string; colour: string }>();

for (const item of (toolbox as { contents?: ReadonlyArray<ToolboxCategory> }).contents ?? []) {
  if (item.kind !== "category" || !item.name || !Array.isArray(item.contents)) {
    continue;
  }
  const category = item.name;
  const colour = item.colour ?? "#64748b";
  for (const entry of item.contents) {
    if (entry.kind !== "block" || !entry.type) {
      continue;
    }
    const def = definitionByType.get(entry.type);
    const label = formatBlockLabel(def, entry.type);
    const description = cleanDescription(def?.tooltip);
    const toolboxState: Blockly.serialization.blocks.State = {
      type: entry.type,
      ...(entry.fields ? { fields: entry.fields } : {}),
      ...(entry.inputs ? { inputs: entry.inputs } : {}),
      ...(entry.next ? { next: entry.next } : {}),
    };
    const searchText = [label, category, entry.type.replace(/_/g, " "), entry.type, description]
      .join(" ")
      .toLowerCase();

    categoryByType.set(entry.type, { category, colour });
    catalogEntries.push({
      type: entry.type,
      category,
      colour,
      label,
      description,
      toolboxState,
      searchText,
    });
  }
}

export function getBlockCatalog(): readonly BlockCatalogEntry[] {
  return catalogEntries;
}

export function getBlockCategories(): string[] {
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const entry of catalogEntries) {
    if (!seen.has(entry.category)) {
      seen.add(entry.category);
      categories.push(entry.category);
    }
  }
  return categories;
}

function scoreCatalogEntry(entry: BlockCatalogEntry, query: string, tokens: string[]): number {
  const label = entry.label.toLowerCase();
  const typeWords = entry.type.replace(/_/g, " ").toLowerCase();
  const category = entry.category.toLowerCase();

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

export function searchBlockCatalog(query: string, category?: string | null): BlockCatalogEntry[] {
  const normalized = query.trim().toLowerCase();
  const tokens = normalized ? normalized.split(/\s+/).filter(Boolean) : [];

  const filtered = catalogEntries.filter((entry) => {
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

function summarizeWorkspaceBlock(block: Blockly.Block): string {
  const type = block.type;
  const field = (name: string) => String(block.getFieldValue(name) ?? "").trim();

  switch (type) {
    case "slash_command":
      return `/${field("NAME") || "command"}`;
    case "slash_subcommand": {
      const cmd = field("COMMAND") || "command";
      const group = field("GROUP");
      const sub = field("SUBCOMMAND") || "subcommand";
      return group ? `/${cmd} ${group} ${sub}` : `/${cmd} ${sub}`;
    }
    case "user_command":
      return `User menu: ${field("NAME") || "Inspect"}`;
    case "message_command":
      return `Message menu: ${field("NAME") || "Action"}`;
    case "button_click":
      return `Button: ${field("ID") || "button"}`;
    case "select_menu_trigger":
      return `Select menu: ${field("ID") || "menu"}`;
    case "modal_submit":
      return `Modal: ${field("ID") || "modal"}`;
    case "message_contains":
      return `Message contains "${field("PATTERN")}"`;
    case "message_create":
      return "Message created";
    case "schedule":
      return `Every ${field("INTERVAL") || "1"} ${field("UNIT") || "minutes"}`;
    case "at_time":
      return `At timestamp ${field("TIMESTAMP") || "…"}`;
    case "custom_event":
      return `Custom event: ${field("NAME") || "event"}`;
    case "webhook_received":
      return `Webhook: ${field("NAME") || "orders"}`;
    case "subflow_def":
      return `Subflow: ${field("NAME") || "helper"}`;
    case "subflow_call":
      return `Run subflow: ${field("NAME") || "helper"}`;
    case "reply":
    case "send_message":
    case "reply_rich":
    case "send_rich_message": {
      const content = field("CONTENT");
      const base = formatBlockLabel(definitionByType.get(type), type).replace(/…$/, "").trim();
      return content ? `${base}: "${content.slice(0, 48)}"` : base;
    }
    default: {
      const def = definitionByType.get(type);
      const base = formatBlockLabel(def, type);
      const primary =
        field("NAME") ||
        field("ID") ||
        field("TITLE") ||
        field("LABEL") ||
        field("CONTENT") ||
        field("TEXT");
      return primary ? `${base} (${primary.slice(0, 36)})` : base;
    }
  }
}

export function isTriggerBlock(type: string): boolean {
  const category = categoryByType.get(type)?.category;
  return category === "Interactions" || category === "Gateway Events";
}

export function listWorkspaceBlocks(
  workspace: Blockly.Workspace,
  query = "",
): WorkspaceBlockSummary[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const items: WorkspaceBlockSummary[] = [];

  for (const block of workspace.getAllBlocks(true)) {
    if (block.isShadow()) {
      continue;
    }
    const item = describeWorkspaceBlock(block);
    const searchable =
      `${item.label} ${item.category} ${item.type} ${item.type.replace(/_/g, " ")}`.toLowerCase();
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
        !conn.targetBlock() &&
        checker.canConnect(conn, newBlock.outputConnection, false)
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

    const newBlock = Blockly.serialization.blocks.append(state, workspace, { recordUndo: true });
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
    if (fields.NAME_LOCALIZATIONS === "{}") delete fields.NAME_LOCALIZATIONS;
    if (fields.DESCRIPTION_LOCALIZATIONS === "{}") delete fields.DESCRIPTION_LOCALIZATIONS;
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
  const starter = JSON.stringify(starterWorkspace.blocks.blocks.map(stripBlockPositionAndId));
  const actual = JSON.stringify((current.blocks?.blocks ?? []).map(stripBlockPositionAndId));
  return starter !== actual;
}
