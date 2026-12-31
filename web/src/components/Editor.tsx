import * as Blockly from "blockly";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  CloudCheck,
  CloudOff,
  ExternalLink,
  History,
  Keyboard,
  LayoutGrid,
  LayoutTemplate,
  Image as ImageIcon,
  Languages,
  LibraryBig,
  ListTree,
  Loader2,
  LocateFixed,
  Magnet,
  Maximize2,
  Minus,
  PanelRightOpen,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Undo2,
  Upload,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError, type Plan, api } from "../api.ts";
import { findHandlerIndexByTriggerLabel } from "../blocks/activity.ts";
import { trackEvent } from "../lib/analytics.ts";
import { clearPendingImport, pendingImport } from "../lib/pendingImport.ts";
import { formatPercent, lacksGateway } from "../lib/plan.ts";
import { useI18n } from "../lib/useI18n.ts";
import { type AppTheme, useTheme } from "../lib/useTheme.ts";
import {
  CANVAS_COLOURS,
  CANVAS_START_SCALE,
  createBlocklyTheme,
  registerBlocks,
  sanitizeName,
  starterWorkspace,
} from "../blocks/blocks.ts";
import { setBlocksCloud } from "../blocks/imageField.ts";
import { RENDERER_NAME } from "../blocks/connections.ts";
import { appendBlock, loadProgram, redrawProgram } from "../blocks/slotFields.ts";
import { buildToolbox } from "../blocks/toolbox.ts";
import { blockLocale, say } from "../blocks/wording.ts";
import {
  type OpenedProgram,
  openProgram,
  spreadStacks,
  type WorkspaceState,
} from "../blocks/fromProgram.ts";
import {
  type BlockCatalogEntry,
  describeWorkspaceBlock,
  type WorkspaceBlockSummary,
  duplicateSelectedBlock,
  getBlockCatalog,
  hasCustomWorkspaceBlocks,
  insertBlockState,
  insertCatalogBlock,
  listWorkspaceBlocks,
  toggleSelectedBlockEnabled,
} from "../blocks/catalog.ts";
import { registerWorkspaceContextActions } from "../blocks/contextMenu.ts";
import { getCapabilityForBlockType } from "../blocks/discordCapabilities.ts";
import { setDiscordPickerResources } from "../blocks/discordPicker.ts";
import { estimateEditorCost, EDITOR_HTTP_LIMIT_PER_RUN } from "../blocks/editorCost.ts";
import type { BlockSnippet } from "../blocks/snippets.ts";
import { extractChainToSubflow } from "../blocks/subflowRefactor.ts";
import { previewStaticValue } from "../blocks/valuePreview.ts";
import { isTemplateId } from "../blocks/templateCatalog.ts";
import {
  buildComponentsMessageBlockState,
  buildRichMessageBlockState,
  buildSlashCommandBlockStates,
} from "../blocks/embedBuilder.ts";
import type { BotTemplate } from "../blocks/templates.ts";
import {
  type MissingTargetKind,
  type OutlineNodeId,
  type WorkspaceOutline,
  analyzeWorkspace,
  createMissingTargetBlock,
  findHandlerIndexForTriggerBlock,
} from "../blocks/workspaceAnalysis.ts";
import { syncWorkspaceGraph, usageFromGraph } from "../blocks/workspaceGraph.ts";
import { type WorkspaceInsight, workspaceInsights } from "../blocks/workspaceInsights.ts";
import { type RenameVariableResult, renameVariable } from "../blocks/variableRefactor.ts";
import {
  GenerateError,
  type MissingIntent,
  type ProgramMap,
  findMissingIntents,
  generateProgramWithMap,
  resolveErrorBlockId,
} from "../blocks/generate.ts";
import { type EditorIssue, validateWorkspace } from "../blocks/validate.ts";
import { draftRemote } from "../lib/draftRemote.ts";
import {
  type DraftResolution,
  type DraftStatus,
  DraftSync,
  type StoredDraft,
  sameWorkspace,
} from "../lib/drafts.ts";
import { DEFAULT_EDITOR_PREFS, readEditorPrefs, writeEditorPref } from "../lib/editorPrefs.ts";
import { canvasCommand, hostCanvasStudio, type StudioRequest } from "../blocks/canvasBlock.ts";
import { hostTranslations } from "../blocks/translationsField.ts";
import type { BotCanvas } from "../canvas/canvas.ts";
import { CANVAS_COPY } from "../canvas/copy.ts";
import { localStore } from "../lib/localStore.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { offerPageTools } from "../webmcp/pageTools.ts";
import type {
  BotDetail,
  BotIntents,
  BotResources,
  BotVersionDetail,
  DeployedEnvironment,
  Program,
  SavedProgram,
  Scope,
} from "../types.ts";
import type { BlockSearchMode } from "./BlockSearchDialog.tsx";
import {
  EditorRightPane,
  type RightPaneTab,
  type SelectedBlockDetails,
} from "./EditorRightPane.tsx";
import { PlaceholdersPopover } from "./PlaceholdersPopover.tsx";
import { FieldEditors } from "./fieldEditors/FieldEditors.tsx";
import { Button, Dialog, Input, Notice, Segmented } from "./ui.tsx";
import { Tag } from "./Tag.tsx";

const BlockSearchDialog = lazy(() =>
  import("./BlockSearchDialog.tsx").then((mod) => ({ default: mod.BlockSearchDialog })),
);
const EmbedBuilderDialog = lazy(() =>
  import("./EmbedBuilderDialog.tsx").then((mod) => ({ default: mod.EmbedBuilderDialog })),
);
const HistoryDialog = lazy(() =>
  import("./HistoryDialog.tsx").then((mod) => ({ default: mod.HistoryDialog })),
);
const ImportExportDialog = lazy(() =>
  import("./ImportExportDialog.tsx").then((mod) => ({ default: mod.ImportExportDialog })),
);
const ShortcutsDialog = lazy(() =>
  import("./ShortcutsDialog.tsx").then((mod) => ({ default: mod.ShortcutsDialog })),
);
const BlockDocsDialog = lazy(() =>
  import("./BlockDocsDialog.tsx").then((mod) => ({ default: mod.BlockDocsDialog })),
);
const TemplateDialog = lazy(() =>
  import("./TemplateDialog.tsx").then((mod) => ({ default: mod.TemplateDialog })),
);
const HelperLibraryDialog = lazy(() =>
  import("./HelperLibraryDialog.tsx").then((mod) => ({ default: mod.HelperLibraryDialog })),
);
import type { VariableRef } from "./WorkspaceOutlineDialog.tsx";
import { translated } from "../i18n/catalog.ts";
const CanvasStudio = lazy(() =>
  import("./canvas/CanvasStudio.tsx").then((mod) => ({ default: mod.CanvasStudio })),
);
const TranslationsDialog = lazy(() =>
  import("./TranslationsDialog.tsx").then((mod) => ({ default: mod.TranslationsDialog })),
);
const WorkspaceOutlineDialog = lazy(() =>
  import("./WorkspaceOutlineDialog.tsx").then((mod) => ({ default: mod.WorkspaceOutlineDialog })),
);

type SaveState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "saving" }
  | { kind: "saved"; environment: DeployedEnvironment }
  /** `upgrade`: the server refused the save because the bot's plan doesn't allow it. */
  | { kind: "error"; message: string; upgrade?: boolean }
  /** `version` was saved elsewhere since these blocks were opened. */
  | { kind: "conflict"; version: number };

/** What to say of a version whose blocks were just made from its program. */
interface OpenedVersion {
  version: number;
  /** Whether the bot runs it already; `null` when the user opened it from the history. */
  online: boolean | null;
  /** The triggers and subflows whose blocks do not say all that the program does. */
  incomplete: string[];
  /** Why there are no blocks for it: those on screen are older. */
  failure: string | null;
}

/** What the browser's assistant just changed, until the user edits the blocks. */
interface AssistantChange {
  labels: string[];
  /** The blocks as it left them. */
  blocks: string;
}

type IntentsState =
  | { kind: "loading" }
  | { kind: "ready"; intents: BotIntents }
  | { kind: "error" };

type PreviewState = { program: Program | null; map: ProgramMap | null; error: string | null };

/** Applies the app theme to the canvas, including the grid lines Blockly only colours at injection. */
function applyCanvasTheme(editor: Blockly.WorkspaceSvg, theme: AppTheme) {
  editor.setTheme(createBlocklyTheme(theme));
  const patternId = editor.getGrid()?.getPatternId();
  if (patternId) {
    for (const line of document.getElementById(patternId)?.querySelectorAll("line") ?? []) {
      line.setAttribute("stroke", CANVAS_COLOURS[theme].grid);
    }
  }
}

const INTENT_WARNING_ID = "disblock_intent";
const SAVE_WARNING_ID = "disblock_save";
const VALIDATION_WARNING_ID = "disblock_validation";
const GRAPH_WARNING_ID = "disblock_graph";
/** Graph checks wait for the workspace to settle, so a drag does not rewrite the graph each step. */
const GRAPH_CHECK_DELAY_MS = 500;

/** Where the edits not yet live are kept, next to the Save button. */
function DraftState({ status }: { status: DraftStatus }) {
  const { copy } = useI18n();
  const text = copy.editor.draft.status;
  const [Icon, tone, label, title] = {
    none: [AlertCircle, "text-muted-foreground", text.notLive, text.notLiveTitle] as const,
    saving: [Loader2, "text-muted-foreground", text.saving, text.notLiveTitle] as const,
    saved: [CloudCheck, "text-muted-foreground", text.saved, text.notLiveTitle] as const,
    local: [CloudOff, "text-warning", text.local, text.localTitle] as const,
  }[status];
  return (
    <span
      role="status"
      title={title}
      className={cn("inline-flex items-center gap-1.5 px-1 text-xs font-medium", tone)}
    >
      <Icon
        className={cn("size-3.5", status === "saving" && "motion-safe:animate-spin")}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

/** The blocks of a version saved without any, or why there are none. */
function openVersion(
  program: Program,
  before: object | null,
): { opened: OpenedProgram | null; failure: string | null } {
  try {
    return { opened: openProgram(program, before as WorkspaceState | null), failure: null };
  } catch (error) {
    if (error instanceof GenerateError) {
      return { opened: null, failure: error.message };
    }
    throw error;
  }
}

function hasBlocks(workspace: object): boolean {
  return "blocks" in workspace;
}

function focusWarningBlock(editor: Blockly.WorkspaceSvg, block: Blockly.BlockSvg) {
  block.select();
  editor.centerOnBlock(block.id);
  const icon = block.getIcon(Blockly.icons.IconType.WARNING);
  if (icon instanceof Blockly.icons.WarningIcon) {
    void icon.setBubbleVisible(true);
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return Boolean(target.closest(".blocklyHtmlInput, .blocklyWidgetDiv"));
}

function getBlockDetails(
  editor: Blockly.WorkspaceSvg,
  block: Blockly.Block | null,
): SelectedBlockDetails | null {
  if (!block || block.workspace !== editor || block.isShadow()) {
    return null;
  }
  const summary = describeWorkspaceBlock(block);
  const catalogEntry = getBlockCatalog().find((entry) => entry.type === block.type);
  return {
    ...summary,
    description: catalogEntry?.description ?? "",
    capability: getCapabilityForBlockType(block.type),
    canRun: summary.isTrigger && block.getParent() === null && block.isEnabled(),
    valuePreview: previewStaticValue(block),
  };
}

function getSelectedBlockDetails(editor: Blockly.WorkspaceSvg): SelectedBlockDetails | null {
  const selected = Blockly.common.getSelected();
  return selected instanceof Blockly.Block ? getBlockDetails(editor, selected) : null;
}

export function Editor({
  bot,
  plan = null,
  allowsGateway = true,
  onSaved,
}: {
  bot: BotDetail;
  /** The bot's plan, once known: one without events gets hints on gateway and schedule blocks. */
  plan?: Plan | null;
  /** The bot can save gateway triggers: its plan includes them, or it is within its grace. */
  allowsGateway?: boolean;
  /** A save or a restore went live. */
  onSaved: (workspace: object, program: Program, saved: SavedProgram) => void;
}) {
  const { copy, locale } = useI18n();
  const navigate = useNavigate();
  const upgradePath = `/bots/${bot.id}/billing`;
  const openUpgrade = useCallback(() => void navigate(upgradePath), [navigate, upgradePath]);
  const container = useRef<HTMLDivElement>(null);
  const workspace = useRef<Blockly.WorkspaceSvg | null>(null);
  const savedSnapshot = useRef("");
  /** The blocks as last opened or saved: only a difference with them makes a draft. */
  const draftBaseline = useRef("");
  const intentWarningBlocks = useRef<Set<string>>(new Set());
  const validationWarningBlocks = useRef<Set<string>>(new Set());
  const graphWarningBlocks = useRef<Set<string>>(new Set());
  /**
   * The editor's words in the current language, for callbacks registered once (the variable
   * blocks' menu entry, validation, saving) that must not change identity with the locale.
   */
  const editorCopy = useRef(copy.editor);
  const saveWarningBlock = useRef<string | null>(null);
  const appliedTemplateRef = useRef<string | null>(null);
  const latestIntents = useRef<IntentsState>({ kind: "loading" });

  const [dirty, setDirty] = useState(false);
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [intentsState, setIntentsState] = useState<IntentsState>({ kind: "loading" });
  const [resources, setResources] = useState<BotResources | null>(null);
  const [refreshingResources, setRefreshingResources] = useState(false);
  const [missingIntents, setMissingIntents] = useState<MissingIntent[]>([]);
  const [checkingIntents, setCheckingIntents] = useState(false);
  const [preview, setPreview] = useState<PreviewState>({
    program: null,
    map: null,
    error: null,
  });
  const [issues, setIssues] = useState<EditorIssue[]>([]);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  // An item a visitor built with one of the public Discord tools, read once when the
  // editor opens on `?import=<kind>`, and the workspace it was added to.
  const [importedEntry] = useState(() => {
    const kind = searchParams.get("import");
    const pending = pendingImport();
    return pending && kind === pending.kind ? pending : null;
  });
  const entryImportedInto = useRef<Blockly.WorkspaceSvg | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(() => searchParams.has("templates"));
  // `?templates=<id>` opens the dialog on that template, as a public template page asks.
  const [requestedTemplate, setRequestedTemplate] = useState(() => {
    const value = searchParams.get("templates");
    return value && isTemplateId(value) ? value : undefined;
  });
  const [hasCustomBlocks, setHasCustomBlocks] = useState(false);
  const [searchMode, setSearchMode] = useState<BlockSearchMode | null>(null);
  const [workspaceBlocks, setWorkspaceBlocks] = useState<WorkspaceBlockSummary[]>([]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [embedBuilderOpen, setEmbedBuilderOpen] = useState(false);
  const [helperLibraryOpen, setHelperLibraryOpen] = useState(false);
  const [extractSubflowBlockId, setExtractSubflowBlockId] = useState<string | null>(null);
  const [extractSubflowName, setExtractSubflowName] = useState("helper");
  const { theme } = useTheme();
  // Read once at injection; later changes go through `applyCanvasTheme`.
  const injectionTheme = useRef(theme);
  const [gridSnap, setGridSnap] = useState(DEFAULT_EDITOR_PREFS.gridSnap);
  const [favoriteBlockTypes, setFavoriteBlockTypes] = useState<string[]>(
    DEFAULT_EDITOR_PREFS.favoriteBlockTypes,
  );
  const [blockAliases, setBlockAliases] = useState<Record<string, string>>(
    DEFAULT_EDITOR_PREFS.blockAliases,
  );
  const [outlineOpen, setOutlineOpen] = useState(false);
  /** The open canvas editor, and what it was opened for. */
  const [studio, setStudio] = useState<
    (StudioRequest & { workspace: Blockly.WorkspaceSvg }) | null
  >(null);
  /** The open translations: of one command's block, or of all of them without one. */
  const [translations, setTranslations] = useState<{
    workspace: Blockly.Workspace;
    blockId: string | null;
  } | null>(null);
  const [outlineRename, setOutlineRename] = useState<VariableRef | null>(null);
  const [outline, setOutline] = useState<WorkspaceOutline>({
    handlers: [],
    subflows: [],
    variables: [],
    orphans: [],
    links: [],
  });
  const [rightPaneOpen, setRightPaneOpen] = useState(true);
  const [rightPaneTab, setRightPaneTab] = useState<RightPaneTab>("preview");
  const [simulatorFocus, setSimulatorFocus] = useState<{
    handlerIndex: number;
    key: number;
  } | null>(null);
  const [zoomPercent, setZoomPercent] = useState(85);
  const [mobilePane, setMobilePane] = useState<"blocks" | "inspector">("blocks");
  const [draftStatus, setDraftStatus] = useState<DraftStatus>("none");
  /** A diverged copy of the draft, from another device or an older session. */
  const [offeredDraft, setOfferedDraft] = useState<StoredDraft | null>(null);
  const [openedVersion, setOpenedVersion] = useState<OpenedVersion | null>(null);
  const [assistantChange, setAssistantChange] = useState<AssistantChange | null>(null);
  const drafts = useMemo(
    () =>
      new DraftSync({
        botId: bot.id,
        database: async () => (await localStore()).db,
        remote: draftRemote(bot.id),
        journal: window.localStorage,
        onStatus: setDraftStatus,
      }),
    [bot.id],
  );
  const [usage, setUsage] = useState<ReadonlyMap<OutlineNodeId, readonly string[]> | null>(null);
  const [insights, setInsights] = useState<WorkspaceInsight[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<SelectedBlockDetails | null>(null);

  // The workspace is loaded once per bot: later saves update `bot.workspace`
  // through `onSaved`, and must not reload the editor under the user.
  const initialWorkspace = useRef(bot.workspace);
  const initialVersion = useRef({ number: bot.latest_version, unopened: bot.unopened_version });
  /** The bot's own blocks as first shown, which its drafts differ from. */
  const openedWorkspace = useRef<object | null>(null);

  /** The language the blocks are drawn in when the canvas is built. */
  const injectionLocale = useRef(locale);
  useEffect(() => {
    injectionLocale.current = locale;
  }, [locale]);

  const syncIntentWarnings = useCallback(
    (editor: Blockly.WorkspaceSvg, state: IntentsState): MissingIntent[] => {
      for (const id of intentWarningBlocks.current) {
        editor.getBlockById(id)?.setWarningText(null, INTENT_WARNING_ID);
      }
      intentWarningBlocks.current.clear();

      if (state.kind !== "ready") {
        setMissingIntents([]);
        return [];
      }
      const missing = findMissingIntents(editor, state.intents);
      for (const item of missing) {
        editor.getBlockById(item.blockId)?.setWarningText(item.message, INTENT_WARNING_ID);
        intentWarningBlocks.current.add(item.blockId);
      }
      setMissingIntents(missing);
      return missing;
    },
    [],
  );

  const clearSaveWarning = useCallback((editor: Blockly.WorkspaceSvg) => {
    if (saveWarningBlock.current) {
      editor.getBlockById(saveWarningBlock.current)?.setWarningText(null, SAVE_WARNING_ID);
      saveWarningBlock.current = null;
    }
  }, []);

  const syncValidationWarnings = useCallback((editor: Blockly.WorkspaceSvg): EditorIssue[] => {
    for (const id of validationWarningBlocks.current) {
      editor.getBlockById(id)?.setWarningText(null, VALIDATION_WARNING_ID);
    }
    validationWarningBlocks.current.clear();

    const found = validateWorkspace(editor, editorCopy.current);
    const messagesByBlock = new Map<string, string[]>();
    for (const issue of found) {
      if (!issue.blockId) {
        continue;
      }
      const list = messagesByBlock.get(issue.blockId) ?? [];
      list.push(issue.message);
      messagesByBlock.set(issue.blockId, list);
    }
    for (const [blockId, messages] of messagesByBlock) {
      editor.getBlockById(blockId)?.setWarningText(messages.join("\n"), VALIDATION_WARNING_ID);
      validationWarningBlocks.current.add(blockId);
    }
    setIssues(found);
    return found;
  }, []);

  const syncPreview = useCallback((editor: Blockly.WorkspaceSvg) => {
    try {
      const { program, map } = generateProgramWithMap(editor);
      setPreview({ program, map, error: null });
    } catch (error) {
      setPreview({
        program: null,
        map: null,
        error: error instanceof Error ? error.message : editorCopy.current.status.previewFailed,
      });
    }
  }, []);

  const showSaveError = useCallback(
    (editor: Blockly.WorkspaceSvg, blockId: string | null, message: string, upgrade = false) => {
      clearSaveWarning(editor);
      const block = blockId ? editor.getBlockById(blockId) : null;
      if (block) {
        block.setWarningText(message, SAVE_WARNING_ID);
        saveWarningBlock.current = block.id;
        focusWarningBlock(editor, block);
      }
      setSave({ kind: "error", message, upgrade });
    },
    [clearSaveWarning],
  );

  useEffect(() => {
    const element = container.current;
    if (!element) {
      return;
    }
    registerBlocks(injectionLocale.current);
    setBlocksCloud(bot.id);
    // Stored preferences arrive from LiliaDB once it is open, see the effect below.
    const editor = Blockly.inject(element, {
      toolbox: buildToolbox(injectionLocale.current),
      theme: createBlocklyTheme(injectionTheme.current),
      renderer: RENDERER_NAME,
      trashcan: true,
      grid: {
        spacing: 24,
        length: 2,
        colour: CANVAS_COLOURS[injectionTheme.current].grid,
        snap: DEFAULT_EDITOR_PREFS.gridSnap,
      },
      // Zoom buttons live in the canvas view island.
      zoom: {
        controls: false,
        wheel: true,
        startScale: CANVAS_START_SCALE,
        maxScale: 2,
        minScale: 0.4,
      },
      move: { scrollbars: true, drag: true, wheel: false },
    });
    workspace.current = editor;

    const saved = initialWorkspace.current;
    const { number: latest, unopened } = initialVersion.current;
    drafts.startFrom(latest);
    const before = hasBlocks(saved) ? saved : null;
    const made = unopened && openVersion(unopened.program, before);
    loadProgram(made?.opened?.workspace ?? before ?? starterWorkspace(blockLocale()), editor);
    if (made?.opened) {
      spreadStacks(editor, made.opened.placed);
    }
    if (made && latest !== null) {
      setOpenedVersion({
        version: latest,
        online: unopened.online,
        incomplete: made.opened?.incomplete ?? [],
        failure: made.failure,
      });
    }
    // The starter template counts as unsaved, so the first save registers it. So does a version
    // that is not online yet: saving is what puts it there.
    const live = before !== null && (!unopened || (unopened.online && made?.opened !== null));
    draftBaseline.current = JSON.stringify(Blockly.serialization.workspaces.save(editor));
    savedSnapshot.current = live ? draftBaseline.current : "";
    openedWorkspace.current = made?.opened?.workspace ?? before;
    setDirty(!live);
    setHasCustomBlocks(hasCustomWorkspaceBlocks(editor));
    setCanUndo(editor.getUndoStack().length > 0);
    setCanRedo(editor.getRedoStack().length > 0);
    syncValidationWarnings(editor);
    syncPreview(editor);
    setOutline(analyzeWorkspace(editor));
    setSelectedBlock(getSelectedBlockDetails(editor));

    const unregisterContextMenu = registerWorkspaceContextActions(editor, {
      onTestTrigger: (triggerBlock) => {
        const handlerIndex = findHandlerIndexForTriggerBlock(editor, triggerBlock.id);
        if (handlerIndex === null) {
          return;
        }
        setSimulatorFocus((prev) => ({ handlerIndex, key: (prev?.key ?? 0) + 1 }));
        setRightPaneOpen(true);
        setRightPaneTab("simulate");
        setMobilePane("inspector");
      },
      onJumpToTarget: (_sourceBlock, targetBlock) => {
        if (targetBlock instanceof Blockly.BlockSvg) {
          targetBlock.select();
        }
        editor.centerOnBlock(targetBlock.id);
      },
      onExtractSubflow: (startBlock) => {
        const subflowCount = editor
          .getTopBlocks(true)
          .filter((top) => top.type === "subflow_def").length;
        setExtractSubflowName(`helper_${subflowCount + 1}`);
        setExtractSubflowBlockId(startBlock.id);
      },
      onRenameVariable: (scope, name) => {
        setOutlineRename({ scope, name });
        setOutlineOpen(true);
      },
      renameVariableLabel: () => editorCopy.current.rename.menuItem,
    });

    const unhostTranslations = hostTranslations((blockId) =>
      setTranslations({ workspace: editor, blockId }),
    );
    const unhostCanvasStudio = hostCanvasStudio((request) =>
      setStudio({ workspace: editor, ...request }),
    );

    const syncProgram = () => {
      setSelectedBlock(getSelectedBlockDetails(editor));
      const serialized = Blockly.serialization.workspaces.save(editor);
      const json = JSON.stringify(serialized);
      setDirty(json !== savedSnapshot.current);
      setAssistantChange((change) => (change?.blocks === json ? change : null));
      if (json === savedSnapshot.current) {
        draftBaseline.current = json;
        drafts.revert();
      } else if (json !== draftBaseline.current) {
        draftBaseline.current = json;
        drafts.schedule(serialized);
      }
      setHasCustomBlocks(hasCustomWorkspaceBlocks(editor));
      setCanUndo(editor.getUndoStack().length > 0);
      setCanRedo(editor.getRedoStack().length > 0);
      syncIntentWarnings(editor, latestIntents.current);
      syncValidationWarnings(editor);
      syncPreview(editor);
      setOutline(analyzeWorkspace(editor));
    };

    // Escape puts back the text a field had, and Blockly tells nobody.
    const fieldInputs = Blockly.WidgetDiv.getDiv();
    const onFieldKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        syncProgram();
      }
    };
    fieldInputs?.addEventListener("keydown", onFieldKeyDown);

    editor.addChangeListener((event) => {
      if (event.type === Blockly.Events.SELECTED) {
        const selectedEvent = event as Blockly.Events.Selected;
        setSelectedBlock(
          getBlockDetails(editor, editor.getBlockById(selectedEvent.newElementId ?? "")),
        );
      }
      if (event.type === Blockly.Events.VIEWPORT_CHANGE) {
        setZoomPercent(Math.round(editor.scale * 100));
      }
      if (event.isUiEvent) {
        return;
      }
      if (
        event.type === Blockly.Events.BLOCK_CHANGE ||
        event.type === Blockly.Events.BLOCK_MOVE ||
        event.type === Blockly.Events.BLOCK_DELETE ||
        event.type === Blockly.Events.BLOCK_CREATE
      ) {
        clearSaveWarning(editor);
        setSave((current) => (current.kind === "error" ? { kind: "idle" } : current));
      }
      syncProgram();
    });

    const resize = new ResizeObserver(() => Blockly.svgResize(editor));
    resize.observe(element);

    let active = true;
    latestIntents.current = { kind: "loading" };
    setIntentsState({ kind: "loading" });
    api
      .botIntents(bot.id)
      .then((intents) => {
        if (!active) {
          return;
        }
        const next: IntentsState = { kind: "ready", intents };
        latestIntents.current = next;
        setIntentsState(next);
        syncIntentWarnings(editor, next);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        const next: IntentsState = { kind: "error" };
        latestIntents.current = next;
        setIntentsState(next);
        syncIntentWarnings(editor, next);
      });

    api
      .botResources(bot.id)
      .then((loadedResources) => {
        if (!active) {
          return;
        }
        setResources(loadedResources);
        setDiscordPickerResources(loadedResources);
        editor.render();
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setResources(null);
        setDiscordPickerResources(null);
      });

    const trackedIntentWarnings = intentWarningBlocks.current;
    const trackedValidationWarnings = validationWarningBlocks.current;

    return () => {
      active = false;
      resize.disconnect();
      unregisterContextMenu();
      unhostTranslations();
      unhostCanvasStudio();
      fieldInputs?.removeEventListener("keydown", onFieldKeyDown);
      editor.hideChaff();
      editor.dispose();
      workspace.current = null;
      setDiscordPickerResources(null);
      trackedIntentWarnings.clear();
      trackedValidationWarnings.clear();
      saveWarningBlock.current = null;
    };
  }, [bot.id, clearSaveWarning, drafts, syncIntentWarnings, syncPreview, syncValidationWarnings]);

  // Nothing is asked when leaving: what is still waiting is written on the way out.
  useEffect(() => {
    const leave = () => drafts.flush(true);
    const hide = () => {
      if (document.visibilityState === "hidden") {
        leave();
      }
    };
    const reconnect = () => drafts.retry();
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("online", reconnect);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("online", reconnect);
      drafts.flush();
    };
  }, [drafts]);

  // Preferences (key/value) come from LiliaDB.
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { db } = await localStore();
        const prefs = await readEditorPrefs(db);
        if (active) {
          setGridSnap(prefs.gridSnap);
          setFavoriteBlockTypes(prefs.favoriteBlockTypes);
          setBlockAliases(prefs.blockAliases);
          workspace.current?.getGrid()?.setSnapToGrid(prefs.gridSnap);
        }
      } catch (error) {
        console.warn("LiliaDB: could not load editor preferences.", error);
      }
    })();
    return () => {
      active = false;
    };
  }, [bot.id]);

  // The dependency graph, stored in the LiliaDB graph model once the workspace settles:
  // reachability finds subflows no trigger runs, and tells the outline which triggers end
  // up using each subflow or variable.
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const { db } = await localStore();
          await syncWorkspaceGraph(db, bot.id, outline);
          const found = await workspaceInsights(db, bot.id, outline);
          const nextUsage = outlineOpen ? await usageFromGraph(db, bot.id, outline) : null;
          if (active) {
            setInsights(found);
            if (nextUsage) {
              setUsage(nextUsage);
            }
          }
        } catch (error) {
          console.warn("LiliaDB: could not analyse the workspace graph.", error);
        }
      })();
    }, GRAPH_CHECK_DELAY_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [bot.id, outline, outlineOpen]);

  const insightIssues = useMemo(
    (): EditorIssue[] =>
      insights.map((insight) => {
        const text = copy.editor.insights;
        if (insight.kind === "unreachable_subflow") {
          return {
            id: `graph:subflow:${insight.name}`,
            severity: "warning",
            category: "structure",
            blockId: insight.blockIds[0] ?? "",
            triggerLabel: text.subflowTag,
            message: insight.calledOnlyByUnreachable
              ? text.calledOnlyByUnreachable(insight.name)
              : text.unreachableSubflow(insight.name),
          };
        }
        const variable = text.variable[insight.scope];
        return {
          id: `graph:${insight.kind}:${insight.scope}:${insight.name}`,
          severity: "warning",
          category: "structure",
          blockId: insight.blockIds[0] ?? "",
          triggerLabel: text.variableTag,
          message:
            insight.kind === "variable_never_read"
              ? text.neverRead(variable, insight.name)
              : text.neverWritten(variable, insight.name),
        };
      }),
    [copy, insights],
  );

  // Graph checks mark their blocks under their own warning id, so validation, which
  // rewrites its warnings on every change, leaves them alone.
  useEffect(() => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    for (const id of graphWarningBlocks.current) {
      editor.getBlockById(id)?.setWarningText(null, GRAPH_WARNING_ID);
    }
    graphWarningBlocks.current.clear();
    const messagesByBlock = new Map<string, string[]>();
    for (const [index, insight] of insights.entries()) {
      const message = insightIssues[index]?.message;
      if (!message) {
        continue;
      }
      for (const blockId of insight.blockIds) {
        messagesByBlock.set(blockId, [...(messagesByBlock.get(blockId) ?? []), message]);
      }
    }
    for (const [blockId, messages] of messagesByBlock) {
      editor.getBlockById(blockId)?.setWarningText(messages.join("\n"), GRAPH_WARNING_ID);
      graphWarningBlocks.current.add(blockId);
    }
  }, [insights, insightIssues]);

  const allIssues = useMemo(() => [...issues, ...insightIssues], [issues, insightIssues]);

  useEffect(() => {
    const editor = workspace.current;
    const rawSim = searchParams.get("simulate");
    const rawTrigger = searchParams.get("replayTrigger");
    if (!editor || (rawSim === null && rawTrigger === null)) {
      return;
    }

    try {
      const { program: generated, map: generatedMap } = generateProgramWithMap(editor);
      if (generated.handlers.length > 0) {
        let matchedIdx: number | null = null;
        if (rawTrigger) {
          matchedIdx = findHandlerIndexByTriggerLabel(generated, rawTrigger);
        }
        if (matchedIdx === null && rawSim !== null) {
          const parsed = Number.parseInt(rawSim, 10);
          if (Number.isFinite(parsed) && parsed >= 0 && parsed < generated.handlers.length) {
            matchedIdx = parsed;
          }
        }
        const handlerIndex = matchedIdx ?? 0;
        setSimulatorFocus((prev) => ({ handlerIndex, key: (prev?.key ?? 0) + 1 }));
        setRightPaneOpen(true);
        setRightPaneTab("simulate");
        setMobilePane("inspector");
        const blockId = generatedMap.handlers[handlerIndex]?.triggerBlockId;
        if (blockId) {
          const targetBlock = editor.getBlockById(blockId);
          if (targetBlock instanceof Blockly.BlockSvg) {
            targetBlock.select();
          }
          editor.centerOnBlock(blockId);
        }
      }
    } catch {
      // Invalid workspace stays on normal validation path.
    }

    const next = new URLSearchParams(searchParams);
    next.delete("simulate");
    next.delete("replayTrigger");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // `?import=<kind>` adds that tool's blocks to the workspace, once per workspace: a
  // workspace built again (Strict Mode mounts the editor twice) gets it too.
  useEffect(() => {
    const editor = workspace.current;
    if (!editor || !importedEntry || entryImportedInto.current === editor) {
      return;
    }
    if (importedEntry.kind === "embed") {
      insertBlockState(editor, buildRichMessageBlockState(importedEntry.spec, say));
    } else if (importedEntry.kind === "components") {
      insertBlockState(editor, buildComponentsMessageBlockState(importedEntry.spec, say));
    } else if (importedEntry.kind === "command") {
      for (const state of buildSlashCommandBlockStates(importedEntry.spec, say)) {
        insertBlockState(editor, state, null);
      }
    }
    entryImportedInto.current = editor;
    clearPendingImport();
  }, [importedEntry]);

  useEffect(() => {
    if (!searchParams.has("import")) {
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete("import");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const refreshResources = useCallback(async () => {
    setRefreshingResources(true);
    try {
      const loaded = await api.botResources(bot.id);
      setResources(loaded);
      setDiscordPickerResources(loaded);
      workspace.current?.render();
    } catch {
      // Keep current resources if Discord is temporarily unreachable.
    } finally {
      setRefreshingResources(false);
    }
  }, [bot.id]);

  const recheckIntents = useCallback(async () => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    setCheckingIntents(true);
    try {
      const intents = await api.botIntents(bot.id);
      const next: IntentsState = { kind: "ready", intents };
      latestIntents.current = next;
      setIntentsState(next);
      const missing = syncIntentWarnings(editor, next);
      if (missing.length === 0) {
        setSave((current) => (current.kind === "error" ? { kind: "idle" } : current));
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : editorCopy.current.status.intentsCheckFailed;
      setSave({ kind: "error", message });
    } finally {
      setCheckingIntents(false);
    }
  }, [bot.id, syncIntentWarnings]);

  const saveProgram = useCallback(async () => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    clearSaveWarning(editor);

    let program: Program;
    let map: ReturnType<typeof generateProgramWithMap>["map"];
    try {
      ({ program, map } = generateProgramWithMap(editor));
    } catch (error) {
      if (!(error instanceof GenerateError)) {
        throw error;
      }
      showSaveError(editor, error.blockId, error.message);
      return;
    }

    const validationErrors = syncValidationWarnings(editor).filter(
      (issue) => issue.severity === "error",
    );
    if (validationErrors.length > 0) {
      const first = validationErrors[0];
      const block = first.blockId ? editor.getBlockById(first.blockId) : null;
      if (block) {
        focusWarningBlock(editor, block);
      }
      setIssuesOpen(true);
      setSave({ kind: "error", message: first.message });
      return;
    }

    const needsPrivilegedIntent = program.handlers.some(
      (handler) =>
        handler.trigger.type === "member_join" ||
        handler.trigger.type === "member_leave" ||
        handler.trigger.type === "member_update" ||
        handler.trigger.type === "message_contains" ||
        handler.trigger.type === "message_edit",
    );
    if (needsPrivilegedIntent) {
      setSave({ kind: "checking" });
      try {
        const freshIntents = await api.botIntents(bot.id);
        const next: IntentsState = { kind: "ready", intents: freshIntents };
        latestIntents.current = next;
        setIntentsState(next);
        const missing = syncIntentWarnings(editor, next);
        if (missing.length > 0) {
          const first = missing[0];
          const block = editor.getBlockById(first.blockId);
          if (block) {
            focusWarningBlock(editor, block);
          }
          setSave({ kind: "error", message: first.message });
          return;
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 400) {
          setSave({ kind: "error", message: error.message });
          return;
        }
      }
    }

    setSave({ kind: "saving" });
    const state = Blockly.serialization.workspaces.save(editor);
    const versionedWorkspace = { schema_version: 2, ...state };
    const published = JSON.stringify(state);
    try {
      const saved = await api.saveProgram(
        bot.id,
        versionedWorkspace,
        program,
        drafts.baseVersion,
        appliedTemplateRef.current,
      );
      drafts.startFrom(saved.version);
      trackEvent("program_saved", {
        bot_id: bot.id,
        handlers: program.handlers.length,
        source_template: appliedTemplateRef.current,
      });
      savedSnapshot.current = published;
      void drafts.clear();
      setOfferedDraft(null);
      setOpenedVersion(null);
      // Blocks edited while the request ran are a new draft on top of what was saved.
      const current = Blockly.serialization.workspaces.save(editor);
      draftBaseline.current = JSON.stringify(current);
      const editedMeanwhile = draftBaseline.current !== published;
      if (editedMeanwhile) {
        drafts.schedule(current);
      }
      setDirty(editedMeanwhile);
      setSave({ kind: "saved", environment: saved.environment });
      onSaved(versionedWorkspace, program, saved);
    } catch (error) {
      if (error instanceof ApiError && error.version !== undefined) {
        if (error.versionConflict) {
          setSave({ kind: "conflict", version: error.version });
          return;
        }
        // Saved, but not online: the next save starts from it.
        drafts.startFrom(error.version);
      }
      const message = error instanceof Error ? error.message : editorCopy.current.status.saveFailed;
      const upgrade = error instanceof ApiError && error.planRequired;
      if (error instanceof ApiError && error.location) {
        const blockId = resolveErrorBlockId(map, error.location);
        showSaveError(editor, blockId, message, upgrade);
      } else {
        setSave({ kind: "error", message, upgrade });
      }
    }
  }, [
    bot.id,
    clearSaveWarning,
    drafts,
    onSaved,
    showSaveError,
    syncIntentWarnings,
    syncValidationWarnings,
  ]);

  const openBlockSearch = useCallback((mode: BlockSearchMode) => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    Blockly.WidgetDiv.hide();
    Blockly.DropDownDiv.hideWithoutAnimation();
    setWorkspaceBlocks(listWorkspaceBlocks(editor));
    setSearchMode(mode);
  }, []);

  const handleInsertCatalogBlock = useCallback((entry: BlockCatalogEntry) => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    const inserted = insertCatalogBlock(editor, entry);
    if (inserted instanceof Blockly.BlockSvg) {
      inserted.select();
    }
    setSelectedBlock(getBlockDetails(editor, inserted));
  }, []);

  const handleInsertSnippet = useCallback((snippet: BlockSnippet) => {
    void import("../blocks/snippets.ts").then(({ insertSnippet }) => {
      const editor = workspace.current;
      if (!editor) {
        return;
      }
      insertSnippet(editor, snippet);
    });
  }, []);

  const handleFocusWorkspaceBlock = useCallback((blockId: string) => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    const block = editor.getBlockById(blockId);
    if (!block) {
      return;
    }
    if (block instanceof Blockly.BlockSvg) {
      block.select();
    }
    editor.centerOnBlock(block.id);
  }, []);

  const handleUndo = useCallback(() => {
    workspace.current?.undo(false);
  }, []);

  const handleRedo = useCallback(() => {
    workspace.current?.undo(true);
  }, []);

  const handleCleanUp = useCallback(() => {
    workspace.current?.cleanUp();
  }, []);

  const handleZoomToFit = useCallback(() => {
    workspace.current?.zoomToFit();
  }, []);

  const handleDuplicateBlock = useCallback((blockId: string) => {
    const editor = workspace.current;
    const block = editor?.getBlockById(blockId);
    if (editor && block) {
      const duplicate = duplicateSelectedBlock(editor, block);
      setSelectedBlock(getBlockDetails(editor, duplicate));
    }
  }, []);

  const handleToggleBlockEnabled = useCallback((blockId: string) => {
    const editor = workspace.current;
    const block = editor?.getBlockById(blockId);
    if (editor && block) {
      toggleSelectedBlockEnabled(editor, block);
      setSelectedBlock(getBlockDetails(editor, block));
    }
  }, []);

  const handleTestBlock = useCallback((blockId: string) => {
    const editor = workspace.current;
    const block = editor?.getBlockById(blockId);
    if (!editor || !block) {
      return;
    }
    const handlerIndex = findHandlerIndexForTriggerBlock(editor, block.id);
    if (handlerIndex === null) {
      return;
    }
    setSimulatorFocus((prev) => ({ handlerIndex, key: (prev?.key ?? 0) + 1 }));
    setRightPaneOpen(true);
    setRightPaneTab("simulate");
    setMobilePane("inspector");
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Browser autofill and password managers send "keydown" events without a key.
      if (!event.key) {
        return;
      }
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === "s") {
        event.preventDefault();
        void saveProgram();
        return;
      }

      if (mod && key === "k") {
        event.preventDefault();
        if (searchMode === "add") {
          setSearchMode(null);
        } else {
          setTemplatesOpen(false);
          setShortcutsOpen(false);
          setHistoryOpen(false);
          openBlockSearch("add");
        }
        return;
      }

      if (mod && key === "j") {
        event.preventDefault();
        if (searchMode === "workspace") {
          setSearchMode(null);
        } else {
          setTemplatesOpen(false);
          setShortcutsOpen(false);
          setHistoryOpen(false);
          openBlockSearch("workspace");
        }
        return;
      }

      if (mod && event.shiftKey && key === "o") {
        event.preventDefault();
        setTemplatesOpen(false);
        setShortcutsOpen(false);
        setHistoryOpen(false);
        setImportExportOpen(false);
        setSearchMode(null);
        setOutlineOpen((open) => !open);
        return;
      }

      if (
        templatesOpen ||
        searchMode !== null ||
        shortcutsOpen ||
        docsOpen ||
        historyOpen ||
        importExportOpen ||
        embedBuilderOpen ||
        extractSubflowBlockId !== null ||
        outlineOpen ||
        translations !== null ||
        studio !== null ||
        isEditableTarget(event.target)
      ) {
        return;
      }

      const editor = workspace.current;
      if (!editor) {
        return;
      }

      if (!mod && !event.altKey && event.key === "/") {
        event.preventDefault();
        openBlockSearch("add");
        return;
      }

      if (!mod && !event.altKey && event.key === "?") {
        event.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      if (mod && key === "d") {
        const selected = Blockly.common.getSelected();
        if (selected instanceof Blockly.Block && selected.workspace === editor) {
          event.preventDefault();
          duplicateSelectedBlock(editor);
        }
        return;
      }

      if (mod && key === "e") {
        const selected = Blockly.common.getSelected();
        if (selected instanceof Blockly.Block && selected.workspace === editor) {
          event.preventDefault();
          toggleSelectedBlockEnabled(editor);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    embedBuilderOpen,
    extractSubflowBlockId,
    historyOpen,
    importExportOpen,
    openBlockSearch,
    outlineOpen,
    saveProgram,
    searchMode,
    docsOpen,
    shortcutsOpen,
    studio,
    templatesOpen,
    translations,
  ]);

  const uniqueMissingIntents = useMemo(() => {
    const seen = new Set<MissingIntent["intent"]>();
    return missingIntents.filter((item) => {
      if (seen.has(item.intent)) {
        return false;
      }
      seen.add(item.intent);
      return true;
    });
  }, [missingIntents]);

  const applyTemplate = useCallback(
    (template: BotTemplate, values: Record<string, string>, mode: "append" | "replace") => {
      void import("../blocks/templateInsert.ts").then(({ insertTemplate }) => {
        const editor = workspace.current;
        if (!editor) {
          return;
        }
        clearSaveWarning(editor);
        setSave({ kind: "idle" });
        appliedTemplateRef.current = template.id;
        trackEvent("template_applied", { template_id: template.id, mode, bot_id: bot.id });
        const firstBlock = insertTemplate(editor, template, values, mode);
        Blockly.svgResize(editor);
        if (firstBlock) {
          editor.centerOnBlock(firstBlock.id);
        }
        syncIntentWarnings(editor, latestIntents.current);
        syncValidationWarnings(editor);
        syncPreview(editor);
        setOutline(analyzeWorkspace(editor));
        setHasCustomBlocks(hasCustomWorkspaceBlocks(editor));
        setDirty(
          JSON.stringify(Blockly.serialization.workspaces.save(editor)) !== savedSnapshot.current,
        );
      });
    },
    [bot.id, clearSaveWarning, syncIntentWarnings, syncPreview, syncValidationWarnings],
  );

  const loadWorkspaceIntoEditor = useCallback(
    (
      nextWorkspace: object,
      placed: readonly string[] = [],
      {
        saved,
        recordUndo,
      }: {
        saved?: SavedProgram & { program: Program };
        /** Undoing brings back the blocks that were there. */
        recordUndo?: boolean;
      } = {},
    ) => {
      const editor = workspace.current;
      if (!editor) {
        return;
      }
      clearSaveWarning(editor);
      loadProgram(nextWorkspace, editor, { recordUndo });
      if (placed.length > 0) {
        spreadStacks(editor, placed);
      }
      Blockly.svgResize(editor);
      const serialized = Blockly.serialization.workspaces.save(editor);
      if (saved) {
        savedSnapshot.current = JSON.stringify(serialized);
        draftBaseline.current = savedSnapshot.current;
        setDirty(false);
        setSave({ kind: "saved", environment: saved.environment });
        drafts.startFrom(saved.version);
        onSaved(serialized, saved.program, saved);
      } else {
        setDirty(JSON.stringify(serialized) !== savedSnapshot.current);
        setSave({ kind: "idle" });
      }
      setHasCustomBlocks(hasCustomWorkspaceBlocks(editor));
      setCanUndo(editor.getUndoStack().length > 0);
      setCanRedo(editor.getRedoStack().length > 0);
      syncIntentWarnings(editor, latestIntents.current);
      syncValidationWarnings(editor);
      syncPreview(editor);
      setOutline(analyzeWorkspace(editor));
    },
    [clearSaveWarning, drafts, onSaved, syncIntentWarnings, syncPreview, syncValidationWarnings],
  );

  // The draft opens by itself, unless blocks were edited while it was being read.
  const openDrafts = useEffectEvent(({ apply, offer }: DraftResolution) => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    const program = openedWorkspace.current;
    const differs = (draft: StoredDraft | null) =>
      draft && !(program && sameWorkspace(draft.workspace, program)) ? draft : null;
    const draft = differs(apply);
    const onScreen = () => JSON.stringify(Blockly.serialization.workspaces.save(editor));
    if (drafts.edited || onScreen() !== draftBaseline.current) {
      setOfferedDraft(draft ?? differs(offer));
      return;
    }
    if (draft) {
      loadWorkspaceIntoEditor(draft.workspace);
      draftBaseline.current = onScreen();
      drafts.adopt(draft);
    }
    setOfferedDraft(differs(offer));
  });
  useEffect(() => {
    let active = true;
    void drafts.load().then((found) => {
      if (active) {
        openDrafts(found);
      }
    });
    return () => {
      active = false;
    };
  }, [drafts]);

  /** The blocks of an older version, made from its program when it has none. */
  const blocksOf = useCallback((version: BotVersionDetail): OpenedProgram => {
    const editor = workspace.current;
    if (version.workspace || !editor) {
      return { workspace: { ...version.workspace }, placed: [], incomplete: [] };
    }
    return openProgram(version.program, Blockly.serialization.workspaces.save(editor));
  }, []);

  const showOpenedVersion = useCallback((version: BotVersionDetail, incomplete: string[]) => {
    setOpenedVersion(
      incomplete.length > 0
        ? { version: version.version, online: null, incomplete, failure: null }
        : null,
    );
  }, []);

  const handleLoadDraftVersion = useCallback(
    (version: BotVersionDetail) => {
      const opened = blocksOf(version);
      loadWorkspaceIntoEditor(opened.workspace, opened.placed);
      showOpenedVersion(version, opened.incomplete);
    },
    [blocksOf, loadWorkspaceIntoEditor, showOpenedVersion],
  );

  const handleRestoreVersion = useCallback(
    async (version: BotVersionDetail) => {
      const opened = blocksOf(version);
      const restored = await api.restoreBotVersion(bot.id, version.id, opened.workspace);
      void drafts.clear();
      setOfferedDraft(null);
      loadWorkspaceIntoEditor(restored.workspace ?? opened.workspace, opened.placed, {
        saved: {
          program: restored.program,
          environment: restored.environment,
          version: restored.version.version,
        },
      });
      showOpenedVersion(version, opened.incomplete);
    },
    [blocksOf, bot.id, drafts, loadWorkspaceIntoEditor, showOpenedVersion],
  );

  const openSavedVersion = useCallback(() => {
    // The blocks on screen stay in the draft, offered once the bot is opened again.
    drafts.flush(true);
    window.location.reload();
  }, [drafts]);

  const saveOverVersion = useCallback(
    (version: number) => {
      drafts.startFrom(version);
      void saveProgram();
    },
    [drafts, saveProgram],
  );

  const handleImportWorkspace = useCallback(
    (imported: object, mode: "replace" | "append") => {
      const editor = workspace.current;
      if (!editor) {
        return;
      }
      if (mode === "replace") {
        loadWorkspaceIntoEditor(imported);
        return;
      }
      const importedBlocks = (
        imported as { blocks?: { blocks?: Blockly.serialization.blocks.State[] } }
      ).blocks?.blocks;
      if (!Array.isArray(importedBlocks) || importedBlocks.length === 0) {
        return;
      }
      const existing = editor.getTopBlocks(true);
      let baseY = 40;
      for (const top of existing) {
        const rect = top.getBoundingRectangle();
        baseY = Math.max(baseY, rect.bottom + 48);
      }
      const minY = Math.min(...importedBlocks.map((block) => block.y ?? 40));

      let firstCreated: Blockly.Block | null = null;
      Blockly.Events.setGroup(true);
      try {
        for (const block of importedBlocks) {
          const positioned: Blockly.serialization.blocks.State = {
            ...block,
            x: block.x ?? 40,
            y: (block.y ?? 40) - minY + baseY,
          };
          const created = appendBlock(positioned, editor);
          if (!firstCreated) {
            firstCreated = created;
          }
        }
      } finally {
        Blockly.Events.setGroup(false);
      }
      Blockly.svgResize(editor);
      if (firstCreated) {
        editor.centerOnBlock(firstCreated.id);
      }
      setHasCustomBlocks(hasCustomWorkspaceBlocks(editor));
      setCanUndo(editor.getUndoStack().length > 0);
      setCanRedo(editor.getRedoStack().length > 0);
      syncIntentWarnings(editor, latestIntents.current);
      syncValidationWarnings(editor);
      syncPreview(editor);
      setOutline(analyzeWorkspace(editor));
      const serialized = Blockly.serialization.workspaces.save(editor);
      setDirty(JSON.stringify(serialized) !== savedSnapshot.current);
      setSave({ kind: "idle" });
    },
    [loadWorkspaceIntoEditor, syncIntentWarnings, syncPreview, syncValidationWarnings],
  );

  const handleRestoreDraft = useCallback(() => {
    if (!offeredDraft) {
      return;
    }
    setOfferedDraft(null);
    loadWorkspaceIntoEditor(offeredDraft.workspace);
  }, [loadWorkspaceIntoEditor, offeredDraft]);

  const handleDiscardDraft = useCallback(() => {
    // A draft being edited replaces the other copy by itself.
    if (!drafts.edited) {
      void drafts.clear();
    }
    setOfferedDraft(null);
  }, [drafts]);

  const openTemplates = () => {
    const editor = workspace.current;
    if (editor) {
      setHasCustomBlocks(hasCustomWorkspaceBlocks(editor));
    }
    setTemplatesOpen(true);
  };

  const closeTemplates = () => {
    setTemplatesOpen(false);
    if (searchParams.has("templates")) {
      const next = new URLSearchParams(searchParams);
      next.delete("templates");
      setSearchParams(next, { replace: true });
    }
  };

  const busy = save.kind === "checking" || save.kind === "saving";

  const describeBot = useEffectEvent(() => ({ name: bot.name, plan }));
  const isDirty = useEffectEvent(() => dirty);
  const applyAssistantChange = useEffectEvent((opened: OpenedProgram, labels: string[]) => {
    const editor = workspace.current;
    if (!editor || busy) {
      throw new Error("Nothing changed: the user is saving the bot. Try again in a moment.");
    }
    editor.hideChaff();
    loadWorkspaceIntoEditor(opened.workspace, opened.placed, { recordUndo: true });
    setAssistantChange({
      labels,
      blocks: JSON.stringify(Blockly.serialization.workspaces.save(editor)),
    });
  });

  // The assistant of the user's browser works on the open blocks, through WebMCP.
  useEffect(() => {
    const controller = new AbortController();
    offerPageTools(async () => {
      const { editorTools } = await import("../webmcp/editorTools.ts");
      return editorTools({
        bot: () => describeBot(),
        workspace: () => workspace.current,
        unsaved: () => isDirty(),
        issues: () =>
          workspace.current ? validateWorkspace(workspace.current, editorCopy.current) : [],
        apply: (opened, labels) => applyAssistantChange(opened, labels),
        show: (blockId) => {
          setMobilePane("blocks");
          handleFocusWorkspaceBlock(blockId);
        },
        check: (program) => api.checkProgram(bot.id, program),
        format: (names) => api.programFormat(names),
      });
    }, controller.signal);
    return () => controller.abort();
  }, [bot.id, handleFocusWorkspaceBlock]);

  const toggleRightPane = useCallback(() => {
    setRightPaneOpen((open) => !open);
    requestAnimationFrame(() => {
      if (workspace.current) {
        Blockly.svgResize(workspace.current);
      }
    });
  }, []);

  const selectMobilePane = useCallback((next: "blocks" | "inspector") => {
    setMobilePane(next);
    if (next === "blocks") {
      requestAnimationFrame(() => {
        if (workspace.current) {
          Blockly.svgResize(workspace.current);
        }
      });
    }
  }, []);

  const getWorkspaceState = useCallback(() => {
    if (!workspace.current) {
      return null;
    }
    return Blockly.serialization.workspaces.save(workspace.current);
  }, []);

  const handleZoomStep = useCallback((delta: number) => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    editor.zoomCenter(delta);
    setZoomPercent(Math.round(editor.scale * 100));
  }, []);

  const handleZoomReset = useCallback(() => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    editor.setScale(1);
    editor.scrollCenter();
    setZoomPercent(100);
  }, []);

  const allTopCollapsed = useMemo(() => {
    const total = outline.handlers.length + outline.subflows.length;
    if (total === 0) {
      return false;
    }
    return (
      outline.handlers.every((item) => item.collapsed) &&
      outline.subflows.every((item) => item.collapsed)
    );
  }, [outline]);

  const handleToggleCollapseAll = useCallback(() => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    const nextCollapsed = !allTopCollapsed;
    Blockly.Events.setGroup(true);
    try {
      for (const top of editor.getTopBlocks(true)) {
        top.setCollapsed(nextCollapsed);
      }
    } finally {
      Blockly.Events.setGroup(false);
    }
    Blockly.svgResize(editor);
    setOutline(analyzeWorkspace(editor));
  }, [allTopCollapsed]);

  // Validation messages are built in the current language: rebuild them when it changes.
  useEffect(() => {
    editorCopy.current = copy.editor;
    if (workspace.current) {
      syncValidationWarnings(workspace.current);
    }
  }, [copy, syncValidationWarnings]);

  // So are the blocks: the palette and the program are drawn again with the new words.
  useEffect(() => {
    const editor = workspace.current;
    if (!editor || blockLocale() === locale) {
      return;
    }
    registerBlocks(locale);
    redrawProgram(editor);
    editor.updateToolbox(buildToolbox(locale));
    intentWarningBlocks.current.clear();
    validationWarningBlocks.current.clear();
    graphWarningBlocks.current.clear();
    clearSaveWarning(editor);
    syncIntentWarnings(editor, latestIntents.current);
    syncValidationWarnings(editor);
    syncPreview(editor);
    setOutline(analyzeWorkspace(editor));
    setSelectedBlock(getSelectedBlockDetails(editor));
  }, [locale, clearSaveWarning, syncIntentWarnings, syncPreview, syncValidationWarnings]);

  const handleRenameVariable = useCallback(
    (scope: Scope, from: string, to: string): RenameVariableResult => {
      const editor = workspace.current;
      return editor ? renameVariable(editor, scope, from, to) : { ok: false, reason: "invalid" };
    },
    [],
  );

  const handleCreateMissingTarget = useCallback((kind: MissingTargetKind, targetId: string) => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    const created = createMissingTargetBlock(editor, kind, targetId);
    Blockly.svgResize(editor);
    if (created instanceof Blockly.BlockSvg) {
      created.select();
    }
    editor.centerOnBlock(created.id);
  }, []);

  useEffect(() => {
    const editor = workspace.current;
    if (editor && editor.getTheme().name !== `disblock_${theme}`) {
      applyCanvasTheme(editor, theme);
    }
  }, [theme]);

  const handleToggleGridSnap = useCallback(() => {
    const next = !gridSnap;
    setGridSnap(next);
    void localStore()
      .then(({ db }) => writeEditorPref(db, "gridSnap", next))
      .catch((error: unknown) => console.warn("LiliaDB: could not save grid snapping.", error));
    workspace.current?.getGrid()?.setSnapToGrid(next);
  }, [gridSnap]);

  const handleToggleFavorite = useCallback((blockType: string) => {
    setFavoriteBlockTypes((current) => {
      const next = current.includes(blockType)
        ? current.filter((entry) => entry !== blockType)
        : [...current, blockType];
      void localStore()
        .then(({ db }) => writeEditorPref(db, "favoriteBlockTypes", next))
        .catch((error: unknown) => console.warn("LiliaDB: could not save block favorites.", error));
      return next;
    });
  }, []);

  const handleSaveAlias = useCallback((blockType: string, rawAlias: string) => {
    const alias = rawAlias.trim().slice(0, 60);
    setBlockAliases((current) => {
      const next = { ...current };
      if (alias) next[blockType] = alias;
      else delete next[blockType];
      void localStore()
        .then(({ db }) => writeEditorPref(db, "blockAliases", next))
        .catch((error: unknown) => console.warn("LiliaDB: could not save block alias.", error));
      return next;
    });
  }, []);

  const handleInsertBuilderStack = useCallback((state: Blockly.serialization.blocks.State) => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    insertBlockState(editor, state);
  }, []);

  const handleAddCanvas = useCallback(
    (canvas: BotCanvas) => {
      const editor = workspace.current;
      if (editor) {
        const command = canvasCommand(
          editor,
          canvas,
          translated(CANVAS_COPY, "canvas", locale).commandDescription,
        );
        void import("../blocks/templateInsert.ts").then(({ appendBelow }) =>
          appendBelow(editor, command),
        );
      }
      setStudio(null);
    },
    [locale],
  );

  const handleInsertHelper = useCallback((state: Blockly.serialization.blocks.State) => {
    const editor = workspace.current;
    if (!editor) return;
    const name = String(state.fields?.NAME ?? "helper");
    const used = new Set(
      editor
        .getTopBlocks(false)
        .filter((block) => block.type === "subflow_def")
        .map((block) => String(block.getFieldValue("NAME") ?? "")),
    );
    let nextName = name;
    let suffix = 2;
    while (used.has(nextName)) nextName = `${name}_${suffix++}`;
    const inserted = insertBlockState(editor, {
      ...state,
      fields: { ...state.fields, NAME: nextName },
    });
    if (inserted instanceof Blockly.BlockSvg) {
      inserted.select();
      editor.centerOnBlock(inserted.id);
      setSelectedBlock(getBlockDetails(editor, inserted));
    }
  }, []);

  const handleConfirmExtractSubflow = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      const editor = workspace.current;
      if (!editor || !extractSubflowBlockId) {
        setExtractSubflowBlockId(null);
        return;
      }
      const startBlock = editor.getBlockById(extractSubflowBlockId);
      if (startBlock) {
        const result = extractChainToSubflow(editor, startBlock, extractSubflowName);
        if (result) {
          Blockly.svgResize(editor);
          if (result.callBlock instanceof Blockly.BlockSvg) {
            result.callBlock.select();
          }
          editor.centerOnBlock(result.callBlock.id);
        }
      }
      setExtractSubflowBlockId(null);
    },
    [extractSubflowBlockId, extractSubflowName],
  );

  const errorCount = useMemo(
    () => allIssues.filter((issue) => issue.severity === "error").length,
    [allIssues],
  );
  const warningCount = allIssues.length - errorCount;
  const editorCost = useMemo(() => estimateEditorCost(preview.program), [preview.program]);

  const saveState =
    save.kind === "error" ? (
      <>
        <span className="truncate text-xs font-medium text-danger" title={save.message}>
          {save.message}
        </span>
        {save.upgrade && (
          <Link to={upgradePath} className={appButtonClass("outline", "sm")}>
            {copy.plans.upgradeBot}
          </Link>
        )}
      </>
    ) : save.kind === "saved" && !dirty ? (
      save.environment === "test" ? (
        <span className="inline-flex items-center gap-1.5 px-1 text-xs font-medium text-spark-ink">
          <Check className="size-3.5" aria-hidden="true" />
          {copy.editor.status.savedTest}
          <Link
            to={`/bots/${bot.id}/environments`}
            className="underline underline-offset-2 hover:text-foreground"
          >
            {copy.editor.status.promote}
          </Link>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 px-1 text-xs font-medium text-spark-ink">
          <Check className="size-3.5" aria-hidden="true" />
          {copy.editor.status.savedLive}
        </span>
      )
    ) : dirty && !busy ? (
      <DraftState status={draftStatus} />
    ) : null;

  return (
    <div className="flex min-h-[560px] flex-1 flex-col overflow-hidden bg-surface-0">
      {intentsState.kind === "ready" && uniqueMissingIntents.length > 0 && (
        <Notice
          tone="warning"
          className="rounded-none border-b border-line px-4"
          title={copy.editor.missingIntents.title(uniqueMissingIntents.length)}
          action={
            <>
              <a
                href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
                target="_blank"
                rel="noreferrer"
                className={appButtonClass("outline", "sm")}
              >
                <ExternalLink />
                {copy.editor.missingIntents.open}
              </a>
              <Button variant="ghost" size="sm" onClick={recheckIntents} disabled={checkingIntents}>
                <RefreshCw className={checkingIntents ? "animate-spin" : undefined} />
                {copy.editor.missingIntents.recheck}
              </Button>
            </>
          }
        >
          {copy.editor.missingIntents.enableBefore(
            uniqueMissingIntents
              .map((item) => item.label)
              .join(` ${copy.editor.missingIntents.and} `),
          )}
          <span className="font-medium">Bot → Privileged Gateway Intents</span>
          {copy.editor.missingIntents.enableAfter}
        </Notice>
      )}
      {offeredDraft && (
        <Notice
          tone="info"
          className="rounded-none border-b border-line px-4"
          title={copy.editor.draft.title}
          action={
            <>
              <Button variant="ghost" size="sm" onClick={handleDiscardDraft}>
                {copy.editor.draft.discard}
              </Button>
              <Button variant="outline" size="sm" onClick={handleRestoreDraft}>
                <RotateCcw aria-hidden="true" />
                {copy.editor.draft.restore}
              </Button>
            </>
          }
        >
          {copy.editor.draft.body}
        </Notice>
      )}
      {assistantChange && (
        <Notice
          tone="info"
          className="rounded-none border-b border-line px-4"
          title={copy.editor.assistantChange.title}
          action={
            <>
              <Button variant="ghost" size="sm" onClick={() => setAssistantChange(null)}>
                {copy.editor.assistantChange.dismiss}
              </Button>
              <Button variant="outline" size="sm" onClick={handleUndo}>
                <Undo2 aria-hidden="true" />
                {copy.editor.assistantChange.undo}
              </Button>
            </>
          }
        >
          {copy.editor.assistantChange.description(assistantChange.labels.join(", "))}
        </Notice>
      )}
      {openedVersion && (
        <Notice
          tone={openedVersion.failure || openedVersion.incomplete.length > 0 ? "warning" : "info"}
          className="rounded-none border-b border-line px-4"
          title={copy.editor.openedVersion.title(openedVersion.version)}
          action={
            <Button variant="ghost" size="sm" onClick={() => setOpenedVersion(null)}>
              {copy.editor.openedVersion.dismiss}
            </Button>
          }
        >
          {openedVersion.failure ? (
            copy.editor.openedVersion.failure(openedVersion.failure)
          ) : (
            <>
              {openedVersion.online !== null &&
                (openedVersion.online
                  ? copy.editor.openedVersion.online
                  : copy.editor.openedVersion.notOnline)}
              {openedVersion.incomplete.length > 0 && (
                <p className="font-medium">
                  {copy.editor.openedVersion.incomplete(openedVersion.incomplete.join(", "))}
                </p>
              )}
            </>
          )}
        </Notice>
      )}
      {save.kind === "conflict" && (
        <Notice
          tone="warning"
          className="rounded-none border-b border-line px-4"
          title={copy.editor.conflict.title(save.version)}
          action={
            <>
              <Button variant="ghost" size="sm" onClick={() => saveOverVersion(save.version)}>
                {copy.editor.conflict.replace}
              </Button>
              <Button variant="outline" size="sm" onClick={openSavedVersion}>
                {copy.editor.conflict.open(save.version)}
              </Button>
            </>
          }
        >
          {copy.editor.conflict.body}
        </Notice>
      )}
      <h1 className="sr-only">{copy.editor.blockEditorTitle}</h1>
      <div
        role="toolbar"
        aria-label={copy.editor.blockEditorTitle}
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-surface-1 px-3 py-2"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label={copy.editor.undo}
            title={copy.editor.undoTitle}
            className="w-7 px-0"
          >
            <Undo2 />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label={copy.editor.redo}
            title={copy.editor.redoTitle}
            className="w-7 px-0"
          >
            <Redo2 />
          </Button>
          <span className="mx-1 h-[18px] w-px bg-line" aria-hidden="true" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openBlockSearch("add")}
            title={copy.editor.findBlockTitle}
          >
            <Search />
            {copy.editor.findBlock}
            <kbd className="hidden rounded-xs bg-surface-3 px-[5px] font-mono text-[11px] leading-4 font-medium text-ink-muted sm:inline">
              ⌘K
            </kbd>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openBlockSearch("workspace")}
            title={copy.editor.jumpTitle}
            aria-label={copy.editor.jump}
            className="w-7 px-0"
          >
            <LocateFixed />
          </Button>
          <Button variant="ghost" size="sm" onClick={openTemplates} disabled={busy}>
            <LayoutTemplate />
            {copy.editor.templates}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setHelperLibraryOpen(true)}
            title={copy.editor.helpersTitle}
          >
            <LibraryBig /> {copy.editor.helpers}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (workspace.current) {
                setOutline(analyzeWorkspace(workspace.current));
              }
              setOutlineOpen(true);
            }}
            title={copy.editor.outlineTitle}
            aria-label={copy.editor.outline}
            className={outline.orphans.length > 0 ? "px-1.5" : "w-7 px-0"}
          >
            <ListTree aria-hidden="true" />
            {outline.orphans.length > 0 && <Tag tone="warning">{outline.orphans.length}</Tag>}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (workspace.current) {
                setTranslations({ workspace: workspace.current, blockId: null });
              }
            }}
            title={copy.editor.translations.buttonTitle}
            aria-label={copy.editor.translations.button}
            className="w-7 px-0"
          >
            <Languages aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setHistoryOpen(true)}
            disabled={busy}
            aria-label={copy.editor.history}
            title={copy.editor.history}
            className="w-7 px-0"
          >
            <History />
          </Button>
          <PlaceholdersPopover />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEmbedBuilderOpen(true)}
            title={copy.editor.embedBuilderTitle}
            aria-label={copy.editor.embedBuilder}
            className="w-7 px-0"
          >
            <Sparkles aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (workspace.current) {
                setStudio({ workspace: workspace.current, canvasId: null, blockId: null });
              }
            }}
            title={translated(CANVAS_COPY, "canvas", locale).open}
            aria-label={translated(CANVAS_COPY, "canvas", locale).title}
            className="w-7 px-0"
          >
            <ImageIcon aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setImportExportOpen(true)}
            title={copy.editor.importExportTitle}
            aria-label={copy.editor.importExport}
            className="w-7 px-0"
          >
            <Upload aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDocsOpen(true)}
            title={copy.editor.docsTitle}
            aria-label={copy.editor.docs}
            className="w-7 px-0"
          >
            <BookOpen aria-hidden="true" />
          </Button>
          <span className="mx-1 h-[18px] w-px bg-line" aria-hidden="true" />
          {allIssues.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-spark-ink">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              {copy.editor.valid}
            </span>
          ) : (
            <button
              type="button"
              aria-expanded={issuesOpen}
              onClick={() => setIssuesOpen((open) => !open)}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-[filter] hover:brightness-110",
                errorCount > 0 ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning",
              )}
            >
              {errorCount > 0 ? (
                <AlertCircle aria-hidden="true" className="size-3.5" />
              ) : (
                <AlertTriangle aria-hidden="true" className="size-3.5" />
              )}
              <span>{copy.editor.issues.count(errorCount, warningCount)}</span>
              <ChevronDown
                aria-hidden="true"
                className={cn("size-3.5 transition-transform", issuesOpen && "rotate-180")}
              />
            </button>
          )}
          {preview.program && (
            <span
              className={cn(
                "inline-flex items-center gap-1 px-2 text-xs font-medium",
                editorCost.httpRequests > EDITOR_HTTP_LIMIT_PER_RUN
                  ? "text-danger"
                  : "text-ink-muted",
              )}
              title={copy.editor.status.costTitle}
            >
              HTTP {editorCost.httpRequests}/{EDITOR_HTTP_LIMIT_PER_RUN} · Discord API ≈{" "}
              {editorCost.discordRequests}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {saveState}
          <Button
            variant="ghost"
            size="sm"
            onClick={refreshResources}
            disabled={busy || refreshingResources}
            title={copy.editor.status.syncTitle}
          >
            <RefreshCw className={refreshingResources ? "animate-spin" : undefined} />
            {resources
              ? copy.editor.status.servers(resources.guilds.length)
              : copy.editor.status.syncDiscord}
          </Button>
          <Button size="sm" onClick={saveProgram} disabled={busy || !dirty}>
            {busy ? <Loader2 className="animate-spin" /> : <Save />}
            {save.kind === "checking"
              ? copy.editor.status.checkingIntents
              : save.kind === "saving"
                ? copy.editor.status.saving
                : copy.editor.save}
          </Button>
        </div>
      </div>
      <div className="flex justify-center border-b border-line bg-surface-1 px-3 py-2 lg:hidden">
        <Segmented<"blocks" | "inspector">
          label={copy.editor.panes.label}
          value={mobilePane}
          onChange={selectMobilePane}
          options={[
            { value: "blocks", label: copy.editor.panes.blocks },
            { value: "inspector", label: copy.editor.panes.inspector },
          ]}
        />
      </div>
      <div className="flex min-h-0 flex-col lg:flex-1 lg:flex-row">
        <div
          className={
            mobilePane === "inspector"
              ? "hidden min-w-0 flex-col lg:flex lg:flex-1"
              : "flex min-w-0 flex-col lg:flex-1"
          }
        >
          {issuesOpen && allIssues.length > 0 && (
            <ul
              aria-label={copy.editor.issues.listLabel}
              className="max-h-40 divide-y divide-line overflow-y-auto border-b border-line bg-surface-1"
            >
              {allIssues.map((issue) => (
                <li key={issue.id}>
                  <button
                    type="button"
                    onClick={() => {
                      const editor = workspace.current;
                      const block = editor?.getBlockById(issue.blockId);
                      if (editor && block) {
                        focusWarningBlock(editor, block);
                      }
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-left text-xs transition-colors hover:bg-surface-3"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {issue.severity === "error" ? (
                        <AlertCircle aria-hidden="true" className="size-3.5 shrink-0 text-danger" />
                      ) : (
                        <AlertTriangle
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-warning"
                        />
                      )}
                      <Tag tone="outline">{issue.triggerLabel}</Tag>
                      <span className="truncate text-ink">{issue.message}</span>
                    </span>
                    <span className="shrink-0 font-medium text-ink-muted">
                      {copy.editor.issues.focus}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="relative h-[560px] min-w-0 lg:h-auto lg:min-h-0 lg:flex-1">
            <div
              className="absolute inset-0 [&>.injectionDiv]:h-full [&>.injectionDiv]:w-full"
              ref={container}
            />
            <FieldEditors resources={resources} />
            <div
              role="toolbar"
              aria-label={copy.editor.canvas.label}
              className="absolute top-3 right-3 z-10 inline-flex items-center gap-0.5 rounded-md border border-line bg-surface-2 p-1 shadow-float"
            >
              <button
                type="button"
                onClick={() => handleZoomStep(-1)}
                aria-label={copy.editor.canvas.zoomOut}
                title={copy.editor.canvas.zoomOut}
                className={appButtonClass("ghost", "icon", "size-7")}
              >
                <Minus aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleZoomReset}
                title={copy.editor.canvas.resetZoom}
                className="h-7 min-w-11 cursor-pointer rounded-sm px-1 text-center font-mono text-[11px] font-medium text-ink-muted hover:bg-surface-3 hover:text-ink"
              >
                {formatPercent(zoomPercent, locale)}
              </button>
              <button
                type="button"
                onClick={() => handleZoomStep(1)}
                aria-label={copy.editor.canvas.zoomIn}
                title={copy.editor.canvas.zoomIn}
                className={appButtonClass("ghost", "icon", "size-7")}
              >
                <Plus aria-hidden="true" />
              </button>
              <span className="mx-1 h-[18px] w-px bg-line" aria-hidden="true" />
              <Button
                variant="ghost"
                size="sm"
                onClick={handleZoomToFit}
                aria-label={copy.editor.canvas.fit}
                title={copy.editor.canvas.fitTitle}
                className="w-7 px-0"
              >
                <Maximize2 />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCleanUp}
                aria-label={copy.editor.canvas.cleanUp}
                title={copy.editor.canvas.cleanUpTitle}
                className="w-7 px-0"
              >
                <LayoutGrid />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleToggleCollapseAll}
                aria-label={
                  allTopCollapsed ? copy.editor.canvas.expandAll : copy.editor.canvas.collapseAll
                }
                title={
                  allTopCollapsed
                    ? copy.editor.canvas.expandAllTitle
                    : copy.editor.canvas.collapseAllTitle
                }
                className="w-7 px-0"
              >
                {allTopCollapsed ? <ChevronsUpDown /> : <ChevronsDownUp />}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleToggleGridSnap}
                aria-pressed={gridSnap}
                aria-label={
                  gridSnap ? copy.editor.canvas.disableSnap : copy.editor.canvas.enableSnap
                }
                title={gridSnap ? copy.editor.canvas.snapOnTitle : copy.editor.canvas.snapOffTitle}
                className={cn("w-7 px-0", gridSnap && "bg-surface-3 text-spark-ink")}
              >
                <Magnet />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShortcutsOpen(true)}
                aria-label={copy.editor.canvas.shortcuts}
                title={copy.editor.canvas.shortcutsTitle}
                className="w-7 px-0"
              >
                <Keyboard />
              </Button>
              {!rightPaneOpen && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={toggleRightPane}
                  className="hidden lg:inline-flex"
                  title={copy.editor.canvas.inspectorTitle}
                >
                  <PanelRightOpen aria-hidden="true" />
                  {copy.editor.canvas.inspector}
                </Button>
              )}
            </div>
          </div>
        </div>
        <EditorRightPane
          bot={bot}
          program={preview.program}
          programMap={preview.map}
          error={preview.error}
          resources={resources}
          activeTab={rightPaneTab}
          onTabChange={setRightPaneTab}
          simulatorFocus={simulatorFocus}
          onFocusBlock={handleFocusWorkspaceBlock}
          selectedBlock={selectedBlock}
          onDuplicateBlock={handleDuplicateBlock}
          onToggleBlockEnabled={handleToggleBlockEnabled}
          onTestBlock={handleTestBlock}
          plan={plan}
          onUpgrade={openUpgrade}
          isFavorite={Boolean(selectedBlock && favoriteBlockTypes.includes(selectedBlock.type))}
          alias={selectedBlock ? blockAliases[selectedBlock.type] : undefined}
          onToggleFavorite={handleToggleFavorite}
          onSaveAlias={handleSaveAlias}
          onToggleCollapse={toggleRightPane}
          className={
            rightPaneOpen
              ? mobilePane === "inspector"
                ? "flex"
                : "hidden lg:flex"
              : mobilePane === "inspector"
                ? "flex lg:hidden"
                : "hidden"
          }
        />
      </div>
      <Suspense fallback={null}>
        {importExportOpen && (
          <ImportExportDialog
            open={importExportOpen}
            botName={bot.name}
            onClose={() => setImportExportOpen(false)}
            getWorkspaceState={getWorkspaceState}
            onImportWorkspace={handleImportWorkspace}
          />
        )}
        {searchMode !== null && (
          <BlockSearchDialog
            open={true}
            initialMode={searchMode}
            workspaceBlocks={workspaceBlocks}
            markPaidBlocks={lacksGateway(plan)}
            favoriteBlockTypes={favoriteBlockTypes}
            blockAliases={blockAliases}
            onClose={() => setSearchMode(null)}
            onInsertBlock={handleInsertCatalogBlock}
            onInsertSnippet={handleInsertSnippet}
            onOpenTemplate={(id) => {
              setRequestedTemplate(id);
              openTemplates();
            }}
            onFocusBlock={handleFocusWorkspaceBlock}
          />
        )}
        {outlineOpen && (
          <WorkspaceOutlineDialog
            open={outlineOpen}
            outline={outline}
            usage={usage}
            onClose={() => {
              setOutlineOpen(false);
              setOutlineRename(null);
            }}
            onFocusBlock={handleFocusWorkspaceBlock}
            onCreateMissingTarget={handleCreateMissingTarget}
            onRenameVariable={handleRenameVariable}
            initialRename={outlineRename}
          />
        )}
        {studio && (
          <CanvasStudio
            {...studio}
            locale={locale}
            onClose={() => setStudio(null)}
            onAddToProgram={handleAddCanvas}
          />
        )}
        {translations && (
          <TranslationsDialog
            open
            workspace={translations.workspace}
            initialBlockId={translations.blockId}
            onClose={() => setTranslations(null)}
            onFocusBlock={handleFocusWorkspaceBlock}
          />
        )}
        {shortcutsOpen && (
          <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        )}
        {docsOpen && (
          <BlockDocsDialog
            open={docsOpen}
            onClose={() => setDocsOpen(false)}
            onInsertBlock={handleInsertCatalogBlock}
          />
        )}
        {historyOpen && (
          <HistoryDialog
            open={historyOpen}
            botId={bot.id}
            dirty={dirty}
            currentProgram={preview.program}
            onClose={() => setHistoryOpen(false)}
            onLoadDraft={handleLoadDraftVersion}
            onRestore={handleRestoreVersion}
          />
        )}
        {templatesOpen && (
          <TemplateDialog
            open={templatesOpen}
            onClose={closeTemplates}
            onApply={applyTemplate}
            hasCustomBlocks={hasCustomBlocks}
            intents={intentsState.kind === "ready" ? intentsState.intents : null}
            resources={resources}
            paidTemplatesAllowed={allowsGateway}
            onUpgrade={openUpgrade}
            initialTemplate={requestedTemplate}
          />
        )}
        {embedBuilderOpen && (
          <EmbedBuilderDialog
            open={embedBuilderOpen}
            bot={bot}
            resources={resources}
            plan={plan}
            onClose={() => setEmbedBuilderOpen(false)}
            onInsertStack={handleInsertBuilderStack}
          />
        )}
        {helperLibraryOpen && (
          <HelperLibraryDialog
            open={helperLibraryOpen}
            onClose={() => setHelperLibraryOpen(false)}
            onInsert={handleInsertHelper}
          />
        )}
      </Suspense>
      <Dialog
        open={extractSubflowBlockId !== null}
        onClose={() => setExtractSubflowBlockId(null)}
        title={copy.editor.extractSubflow.title}
        description={copy.editor.extractSubflow.description}
        size="md"
      >
        <form onSubmit={handleConfirmExtractSubflow} className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">{copy.editor.extractSubflow.nameLabel}</span>
            <Input
              autoFocus
              value={extractSubflowName}
              onChange={(event) => setExtractSubflowName(event.target.value)}
              placeholder="audit_log"
            />
            <span className="block text-xs text-ink-muted">
              {copy.editor.extractSubflow.normalizedId}{" "}
              <code className="font-mono">{sanitizeName(extractSubflowName) || "helper"}</code>
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setExtractSubflowBlockId(null)}>
              {copy.editor.extractSubflow.cancel}
            </Button>
            <Button type="submit" size="sm">
              {copy.editor.extractSubflow.submit}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
