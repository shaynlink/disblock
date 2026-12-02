import * as Blockly from "blockly";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  History,
  Keyboard,
  LayoutGrid,
  LayoutTemplate,
  ListTree,
  Loader2,
  LocateFixed,
  Magnet,
  Maximize2,
  Minus,
  Moon,
  PanelRightOpen,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Sun,
  Undo2,
  Upload,
} from "lucide-react";
import { useBlocker, useSearchParams } from "react-router";
import { ApiError, api } from "../api.ts";
import { findHandlerIndexByTriggerLabel } from "../blocks/activity.ts";
import { useI18n } from "../lib/useI18n.ts";
import {
  createDarkTheme,
  createTheme,
  registerBlocks,
  sanitizeName,
  starterWorkspace,
  toolbox,
} from "../blocks/blocks.ts";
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
import type { BlockSnippet } from "../blocks/snippets.ts";
import { extractChainToSubflow } from "../blocks/subflowRefactor.ts";
import type { BotTemplate } from "../blocks/templates.ts";
import {
  type MissingTargetKind,
  type OutlineNodeId,
  type WorkspaceOutline,
  analyzeWorkspace,
  createMissingTargetBlock,
  findHandlerIndexForTriggerBlock,
} from "../blocks/workspaceAnalysis.ts";
import { workspaceUsage } from "../blocks/workspaceGraph.ts";
import {
  GenerateError,
  type MissingIntent,
  type ProgramMap,
  findMissingIntents,
  generateProgramWithMap,
  resolveErrorBlockId,
} from "../blocks/generate.ts";
import { type EditorIssue, validateWorkspace } from "../blocks/validate.ts";
import { DraftAutosave, type StoredDraft, pruneDrafts, readDraft } from "../lib/drafts.ts";
import { DEFAULT_EDITOR_PREFS, readEditorPrefs, writeEditorPref } from "../lib/editorPrefs.ts";
import { localStore } from "../lib/localStore.ts";
import { buttonClass } from "../lib/styles.ts";
import type { BotDetail, BotIntents, BotResources, Program, RestoredProgram } from "../types.ts";
import type { BlockSearchMode } from "./BlockSearchDialog.tsx";
import {
  EditorRightPane,
  type RightPaneTab,
  type SelectedBlockDetails,
} from "./EditorRightPane.tsx";
import { PlaceholdersPopover } from "./PlaceholdersPopover.tsx";
import { Button, Dialog, Input } from "./ui.tsx";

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
const WorkspaceOutlineDialog = lazy(() =>
  import("./WorkspaceOutlineDialog.tsx").then((mod) => ({ default: mod.WorkspaceOutlineDialog })),
);

type SaveState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

type IntentsState =
  | { kind: "loading" }
  | { kind: "ready"; intents: BotIntents }
  | { kind: "error" };

type PreviewState = { program: Program | null; map: ProgramMap | null; error: string | null };

const CANVAS_GRID_COLOURS = { light: "#e5e5e5", dark: "#3f3f46" } as const;

/** Applies a canvas theme, including the grid lines that Blockly only colours at injection. */
function applyCanvasTheme(editor: Blockly.WorkspaceSvg, theme: "light" | "dark") {
  editor.setTheme(theme === "dark" ? createDarkTheme() : createTheme());
  const patternId = editor.getGrid()?.getPatternId();
  if (patternId) {
    for (const line of document.getElementById(patternId)?.querySelectorAll("line") ?? []) {
      line.setAttribute("stroke", CANVAS_GRID_COLOURS[theme]);
    }
  }
}

const INTENT_WARNING_ID = "disblock_intent";
const SAVE_WARNING_ID = "disblock_save";
const VALIDATION_WARNING_ID = "disblock_validation";

/** A local draft worth offering: one that differs from the bot's saved workspace. */
function recoverableDraft(draft: StoredDraft | null, savedWorkspace: object): StoredDraft | null {
  if (!draft) {
    return null;
  }
  const savedJson = hasBlocks(savedWorkspace) ? JSON.stringify(savedWorkspace) : "";
  return savedJson && JSON.stringify(draft.workspace) === savedJson ? null : draft;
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
  };
}

function getSelectedBlockDetails(editor: Blockly.WorkspaceSvg): SelectedBlockDetails | null {
  const selected = Blockly.common.getSelected();
  return selected instanceof Blockly.Block ? getBlockDetails(editor, selected) : null;
}

export function Editor({
  bot,
  onSaved,
}: {
  bot: BotDetail;
  onSaved: (workspace: object, program: Program) => void;
}) {
  const { copy } = useI18n();
  const container = useRef<HTMLDivElement>(null);
  const workspace = useRef<Blockly.WorkspaceSvg | null>(null);
  const savedSnapshot = useRef("");
  const intentWarningBlocks = useRef<Set<string>>(new Set());
  const validationWarningBlocks = useRef<Set<string>>(new Set());
  const saveWarningBlock = useRef<string | null>(null);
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
  const [templatesOpen, setTemplatesOpen] = useState(() => searchParams.get("templates") === "1");
  const [hasCustomBlocks, setHasCustomBlocks] = useState(false);
  const [searchMode, setSearchMode] = useState<BlockSearchMode | null>(null);
  const [workspaceBlocks, setWorkspaceBlocks] = useState<WorkspaceBlockSummary[]>([]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [embedBuilderOpen, setEmbedBuilderOpen] = useState(false);
  const [extractSubflowBlockId, setExtractSubflowBlockId] = useState<string | null>(null);
  const [extractSubflowName, setExtractSubflowName] = useState("helper");
  const [canvasTheme, setCanvasTheme] = useState(DEFAULT_EDITOR_PREFS.canvasTheme);
  const [gridSnap, setGridSnap] = useState(DEFAULT_EDITOR_PREFS.gridSnap);
  const [outlineOpen, setOutlineOpen] = useState(false);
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
  const [pendingDraft, setPendingDraft] = useState<StoredDraft | null>(null);
  const draftAutosave = useMemo(
    () => new DraftAutosave(async () => (await localStore()).db, bot.id),
    [bot.id],
  );
  const [usage, setUsage] = useState<ReadonlyMap<OutlineNodeId, readonly string[]> | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<SelectedBlockDetails | null>(null);

  // The workspace is loaded once per bot: later saves update `bot.workspace`
  // through `onSaved`, and must not reload the editor under the user.
  const initialWorkspace = useRef(bot.workspace);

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

    const found = validateWorkspace(editor);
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
    if (found.length === 0) {
      setIssuesOpen(false);
    }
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
        error: error instanceof Error ? error.message : "Could not generate preview.",
      });
    }
  }, []);

  const showSaveError = useCallback(
    (editor: Blockly.WorkspaceSvg, blockId: string | null, message: string) => {
      clearSaveWarning(editor);
      const block = blockId ? editor.getBlockById(blockId) : null;
      if (block) {
        block.setWarningText(message, SAVE_WARNING_ID);
        saveWarningBlock.current = block.id;
        focusWarningBlock(editor, block);
      }
      setSave({ kind: "error", message });
    },
    [clearSaveWarning],
  );

  useEffect(() => {
    const element = container.current;
    if (!element) {
      return;
    }
    registerBlocks();
    // Stored preferences arrive from LiliaDB once it is open, see the effect below.
    const editor = Blockly.inject(element, {
      toolbox,
      theme: createTheme(),
      renderer: "zelos",
      trashcan: true,
      grid: {
        spacing: 24,
        length: 2,
        colour: CANVAS_GRID_COLOURS[DEFAULT_EDITOR_PREFS.canvasTheme],
        snap: DEFAULT_EDITOR_PREFS.gridSnap,
      },
      zoom: { controls: true, wheel: true, startScale: 0.85, maxScale: 2, minScale: 0.4 },
      move: { scrollbars: true, drag: true, wheel: false },
    });
    workspace.current = editor;

    const saved = initialWorkspace.current;
    Blockly.serialization.workspaces.load(hasBlocks(saved) ? saved : starterWorkspace, editor);
    // The starter template counts as unsaved, so the first save registers it.
    savedSnapshot.current = hasBlocks(saved)
      ? JSON.stringify(Blockly.serialization.workspaces.save(editor))
      : "";
    setDirty(!hasBlocks(saved));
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
    });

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
      setSelectedBlock(getSelectedBlockDetails(editor));
      const serialized = Blockly.serialization.workspaces.save(editor);
      const isNowDirty = JSON.stringify(serialized) !== savedSnapshot.current;
      setDirty(isNowDirty);
      if (isNowDirty) {
        draftAutosave.schedule(serialized);
      } else {
        void draftAutosave.clear();
      }
      setHasCustomBlocks(hasCustomWorkspaceBlocks(editor));
      setCanUndo(editor.getUndoStack().length > 0);
      setCanRedo(editor.getRedoStack().length > 0);
      if (
        event.type === Blockly.Events.BLOCK_CHANGE ||
        event.type === Blockly.Events.BLOCK_MOVE ||
        event.type === Blockly.Events.BLOCK_DELETE ||
        event.type === Blockly.Events.BLOCK_CREATE
      ) {
        clearSaveWarning(editor);
        setSave((current) => (current.kind === "error" ? { kind: "idle" } : current));
      }
      syncIntentWarnings(editor, latestIntents.current);
      syncValidationWarnings(editor);
      syncPreview(editor);
      setOutline(analyzeWorkspace(editor));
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
      editor.dispose();
      workspace.current = null;
      setDiscordPickerResources(null);
      trackedIntentWarnings.clear();
      trackedValidationWarnings.clear();
      saveWarningBlock.current = null;
    };
  }, [
    bot.id,
    clearSaveWarning,
    draftAutosave,
    syncIntentWarnings,
    syncPreview,
    syncValidationWarnings,
  ]);

  useEffect(() => () => draftAutosave.dispose(), [draftAutosave]);

  // Preferences (key/value) and the bot's unsaved draft (JSON) come from LiliaDB.
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { db } = await localStore();
        const prefs = await readEditorPrefs(db);
        if (active) {
          setCanvasTheme(prefs.canvasTheme);
          setGridSnap(prefs.gridSnap);
          const editor = workspace.current;
          if (editor) {
            applyCanvasTheme(editor, prefs.canvasTheme);
            editor.getGrid()?.setSnapToGrid(prefs.gridSnap);
          }
        }
        await pruneDrafts(db, new Date());
        const draft = recoverableDraft(await readDraft(db, bot.id), initialWorkspace.current);
        if (active) {
          setPendingDraft(draft);
        }
      } catch (error) {
        console.warn("LiliaDB: could not load editor preferences and drafts.", error);
      }
    })();
    return () => {
      active = false;
    };
  }, [bot.id]);

  // The outline's dependency graph, stored in the LiliaDB graph model, tells which
  // triggers end up using each subflow or variable.
  useEffect(() => {
    if (!outlineOpen) {
      return;
    }
    let active = true;
    void (async () => {
      try {
        const { db } = await localStore();
        const next = await workspaceUsage(db, bot.id, outline);
        if (active) {
          setUsage(next);
        }
      } catch (error) {
        console.warn("LiliaDB: could not analyse workspace usage.", error);
      }
    })();
    return () => {
      active = false;
    };
  }, [bot.id, outline, outlineOpen]);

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
      const message = error instanceof Error ? error.message : "Could not check intents";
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
    try {
      await api.saveProgram(bot.id, versionedWorkspace, program);
      savedSnapshot.current = JSON.stringify(state);
      void draftAutosave.clear();
      setPendingDraft(null);
      setDirty(false);
      setSave({ kind: "saved" });
      onSaved(versionedWorkspace, program);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save";
      if (error instanceof ApiError && error.location) {
        const blockId = resolveErrorBlockId(map, error.location);
        showSaveError(editor, blockId, message);
      } else {
        setSave({ kind: "error", message });
      }
    }
  }, [
    bot.id,
    clearSaveWarning,
    draftAutosave,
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
    templatesOpen,
  ]);

  // Leaving with unsaved blocks: ask first, in the app and when closing the tab.
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state !== "blocked") {
      return;
    }
    if (window.confirm("Your blocks have unsaved changes. Leave without saving?")) {
      blocker.proceed();
    } else {
      blocker.reset();
    }
  }, [blocker]);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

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
      void import("../blocks/templates.ts").then(({ insertTemplate }) => {
        const editor = workspace.current;
        if (!editor) {
          return;
        }
        clearSaveWarning(editor);
        setSave({ kind: "idle" });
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
    [clearSaveWarning, syncIntentWarnings, syncPreview, syncValidationWarnings],
  );

  const loadWorkspaceIntoEditor = useCallback(
    (nextWorkspace: object, markSaved: boolean, program?: Program) => {
      const editor = workspace.current;
      if (!editor) {
        return;
      }
      clearSaveWarning(editor);
      Blockly.serialization.workspaces.load(nextWorkspace, editor);
      Blockly.svgResize(editor);
      const serialized = Blockly.serialization.workspaces.save(editor);
      if (markSaved && program) {
        savedSnapshot.current = JSON.stringify(serialized);
        setDirty(false);
        setSave({ kind: "saved" });
        onSaved(serialized, program);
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
    [clearSaveWarning, onSaved, syncIntentWarnings, syncPreview, syncValidationWarnings],
  );

  const handleLoadDraftVersion = useCallback(
    (draftWorkspace: object) => {
      loadWorkspaceIntoEditor(draftWorkspace, false);
    },
    [loadWorkspaceIntoEditor],
  );

  const handleRestoredVersion = useCallback(
    (restored: RestoredProgram) => {
      void draftAutosave.clear();
      setPendingDraft(null);
      loadWorkspaceIntoEditor(restored.workspace, true, restored.program);
    },
    [draftAutosave, loadWorkspaceIntoEditor],
  );

  const handleImportWorkspace = useCallback(
    (imported: object, mode: "replace" | "append") => {
      const editor = workspace.current;
      if (!editor) {
        return;
      }
      if (mode === "replace") {
        loadWorkspaceIntoEditor(imported, false);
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
          const created = Blockly.serialization.blocks.append(positioned, editor, {
            recordUndo: true,
          });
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
    if (!pendingDraft) {
      return;
    }
    const draftWorkspace = pendingDraft.workspace;
    setPendingDraft(null);
    loadWorkspaceIntoEditor(draftWorkspace, false);
  }, [loadWorkspaceIntoEditor, pendingDraft]);

  const handleDiscardDraft = useCallback(() => {
    void draftAutosave.clear();
    setPendingDraft(null);
  }, [draftAutosave]);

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

  const handleToggleCanvasTheme = useCallback(() => {
    const next = canvasTheme === "dark" ? "light" : "dark";
    setCanvasTheme(next);
    void localStore()
      .then(({ db }) => writeEditorPref(db, "canvasTheme", next))
      .catch((error: unknown) => console.warn("LiliaDB: could not save the canvas theme.", error));
    const editor = workspace.current;
    if (editor) {
      applyCanvasTheme(editor, next);
    }
  }, [canvasTheme]);

  const handleToggleGridSnap = useCallback(() => {
    const next = !gridSnap;
    setGridSnap(next);
    void localStore()
      .then(({ db }) => writeEditorPref(db, "gridSnap", next))
      .catch((error: unknown) => console.warn("LiliaDB: could not save grid snapping.", error));
    workspace.current?.getGrid()?.setSnapToGrid(next);
  }, [gridSnap]);

  const handleInsertBuilderStack = useCallback((state: Blockly.serialization.blocks.State) => {
    const editor = workspace.current;
    if (!editor) {
      return;
    }
    insertBlockState(editor, state);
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
    () => issues.filter((issue) => issue.severity === "error").length,
    [issues],
  );
  const warningCount = issues.length - errorCount;

  return (
    <div className="flex min-h-[560px] flex-1 flex-col overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b px-4 py-3">
        <div>
          <h3 className="font-semibold">{copy.editor.blockEditorTitle}</h3>
          <p className="text-sm text-muted-foreground">
            Drag a trigger from the left, or start from a template. Messages accept{" "}
            <code className="text-xs">{"{user}"}</code>,{" "}
            <code className="text-xs">{"{option.NAME}"}</code>,{" "}
            <code className="text-xs">{"{selected}"}</code> and saved variables like{" "}
            <code className="text-xs">{"{member:points}"}</code>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {save.kind === "error" && (
            <span className="text-sm text-destructive">{save.message}</span>
          )}
          {save.kind === "saved" && !dirty && (
            <span className="flex items-center gap-1 text-sm text-green-600">
              <Check className="size-4" />
              Saved and live
            </span>
          )}
          {dirty && !busy && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
          <Button
            variant="outline"
            onClick={refreshResources}
            disabled={busy || refreshingResources}
            title="Reload Discord servers, channels, and roles"
          >
            <RefreshCw className={refreshingResources ? "animate-spin" : undefined} />
            {resources
              ? `${resources.guilds.length} server${resources.guilds.length === 1 ? "" : "s"}`
              : "Sync Discord"}
          </Button>
          <Button variant="outline" onClick={() => setHistoryOpen(true)} disabled={busy}>
            <History />
            {copy.editor.history}
          </Button>
          <Button variant="outline" onClick={openTemplates} disabled={busy}>
            <LayoutTemplate />
            {copy.editor.templates}
          </Button>
          <Button onClick={saveProgram} disabled={busy || !dirty}>
            {busy ? <Loader2 className="animate-spin" /> : <Save />}
            {save.kind === "checking"
              ? "Checking intents…"
              : save.kind === "saving"
                ? "Saving…"
                : copy.editor.save}
          </Button>
        </div>
      </div>
      {intentsState.kind === "ready" && uniqueMissingIntents.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm">
          <div className="flex items-start gap-2 text-amber-950">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <p>
              <span className="font-medium">
                Missing Discord {uniqueMissingIntents.length === 1 ? "intent" : "intents"}:
              </span>{" "}
              {uniqueMissingIntents.map((item) => item.label).join(" and ")}. Enable{" "}
              {uniqueMissingIntents.length === 1 ? "it" : "them"} under{" "}
              <span className="font-medium">Bot → Privileged Gateway Intents</span> before saving.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`https://discord.com/developers/applications/${bot.application_id}/bot`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("outline", "sm")}
            >
              <ExternalLink />
              Open Discord intents
            </a>
            <Button variant="outline" size="sm" onClick={recheckIntents} disabled={checkingIntents}>
              <RefreshCw className={checkingIntents ? "animate-spin" : undefined} />
              Re-check
            </Button>
          </div>
        </div>
      )}
      {pendingDraft && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/30 bg-sky-500/10 px-4 py-2 text-sm"
        >
          <p className="text-sky-950 dark:text-sky-100">
            <span className="font-medium">Unsaved local draft recovered.</span> You have edits from
            an earlier browser session that have not been saved to this bot yet.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleDiscardDraft}>
              Discard
            </Button>
            <Button size="sm" onClick={handleRestoreDraft}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Restore draft
            </Button>
          </div>
        </div>
      )}
      <div className="flex items-center gap-1 border-b bg-muted/20 px-3 py-2 lg:hidden">
        <button
          type="button"
          onClick={() => selectMobilePane("blocks")}
          className={`flex-1 cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            mobilePane === "blocks"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:bg-muted"
          }`}
        >
          Blocks
        </button>
        <button
          type="button"
          onClick={() => selectMobilePane("inspector")}
          className={`flex-1 cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            mobilePane === "inspector"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:bg-muted"
          }`}
        >
          Preview & Test
        </button>
      </div>
      <div className="flex min-h-0 flex-col lg:flex-1 lg:flex-row">
        <div
          className={
            mobilePane === "inspector"
              ? "hidden min-w-0 flex-col lg:flex lg:flex-1"
              : "flex min-w-0 flex-col lg:flex-1"
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => openBlockSearch("add")}
                title="Find and insert a block (⌘K / Ctrl+K)"
              >
                <Search />
                {copy.editor.findBlock}
                <kbd className="hidden rounded border bg-muted px-1 text-[10px] font-medium text-muted-foreground sm:inline">
                  ⌘K
                </kbd>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => openBlockSearch("workspace")}
                title="Jump to a block in this workspace (⌘J / Ctrl+J)"
              >
                <LocateFixed />
                {copy.editor.jump}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (workspace.current) {
                    setOutline(analyzeWorkspace(workspace.current));
                  }
                  setOutlineOpen(true);
                }}
                title="Inspect handlers, subflows, variables, and unlinked targets (⌘⇧O / Ctrl+Shift+O)"
              >
                <ListTree className="size-3.5" aria-hidden="true" />
                {copy.editor.outline}
                {outline.orphans.length > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                    {outline.orphans.length}
                  </span>
                )}
              </Button>
              <PlaceholdersPopover />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEmbedBuilderOpen(true)}
                title="Open visual Embed & Rich Message builder"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                {copy.editor.embedBuilder}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setImportExportOpen(true)}
                title="Import or export .disblock.json workspace"
              >
                <Upload className="size-3.5" aria-hidden="true" />
                {copy.editor.importExport}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDocsOpen(true)}
                title="Browse block reference, placeholders, and support guide"
              >
                <BookOpen className="size-3.5" aria-hidden="true" />
                {copy.editor.docs}
              </Button>
              {issues.length === 0 ? (
                <span className="inline-flex items-center gap-1 px-2 text-xs text-green-700">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  {copy.editor.valid}
                </span>
              ) : (
                <button
                  type="button"
                  aria-expanded={issuesOpen}
                  onClick={() => setIssuesOpen((open) => !open)}
                  className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
                    errorCount > 0
                      ? "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-900 hover:bg-amber-500/15"
                  }`}
                >
                  {errorCount > 0 ? (
                    <AlertCircle aria-hidden="true" className="size-3.5" />
                  ) : (
                    <AlertTriangle aria-hidden="true" className="size-3.5" />
                  )}
                  <span>
                    {errorCount > 0
                      ? `${errorCount} ${errorCount === 1 ? "error" : "errors"}`
                      : `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`}
                    {errorCount > 0 && warningCount > 0
                      ? ` · ${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`
                      : ""}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`size-3.5 transition-transform ${issuesOpen ? "rotate-180" : ""}`}
                  />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleUndo}
                disabled={!canUndo}
                aria-label="Undo"
                title="Undo (⌘Z / Ctrl+Z)"
              >
                <Undo2 />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleRedo}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo (⌘⇧Z / Ctrl+Shift+Z)"
              >
                <Redo2 />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCleanUp}
                aria-label="Clean up blocks"
                title="Tidy up workspace layout"
              >
                <LayoutGrid />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleToggleCollapseAll}
                aria-label={allTopCollapsed ? "Expand all handlers" : "Collapse all handlers"}
                title={
                  allTopCollapsed ? "Expand all top-level blocks" : "Collapse all top-level blocks"
                }
              >
                {allTopCollapsed ? <ChevronsUpDown /> : <ChevronsDownUp />}
              </Button>
              <div className="hidden items-center rounded-md border bg-background px-0.5 sm:inline-flex">
                <button
                  type="button"
                  onClick={() => handleZoomStep(-1)}
                  aria-label="Zoom out"
                  title="Zoom out"
                  className="inline-flex h-7 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Minus className="size-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleZoomReset}
                  title="Reset zoom to 100%"
                  className="min-w-10 cursor-pointer px-1 text-center font-mono text-[11px] font-medium text-muted-foreground hover:text-foreground"
                >
                  {zoomPercent}%
                </button>
                <button
                  type="button"
                  onClick={() => handleZoomStep(1)}
                  aria-label="Zoom in"
                  title="Zoom in"
                  className="inline-flex h-7 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Plus className="size-3" aria-hidden="true" />
                </button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleToggleGridSnap}
                aria-pressed={gridSnap}
                aria-label={gridSnap ? "Disable grid snap" : "Enable grid snap"}
                title={
                  gridSnap ? "Snap to grid enabled (click to toggle)" : "Snap to grid disabled"
                }
              >
                <Magnet className={gridSnap ? "text-primary" : "text-muted-foreground"} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleToggleCanvasTheme}
                aria-label={
                  canvasTheme === "dark"
                    ? "Switch canvas to light theme"
                    : "Switch canvas to dark theme"
                }
                title={canvasTheme === "dark" ? "Switch to light canvas" : "Switch to dark canvas"}
              >
                {canvasTheme === "dark" ? <Sun /> : <Moon />}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleZoomToFit}
                aria-label="Zoom to fit"
                title="Fit all blocks in view"
              >
                <Maximize2 />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShortcutsOpen(true)}
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
              >
                <Keyboard />
              </Button>
              {!rightPaneOpen && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={toggleRightPane}
                  className="hidden lg:inline-flex"
                  title="Show Preview, Simulator & JSON panel"
                >
                  <PanelRightOpen className="size-3.5" aria-hidden="true" />
                  Inspector
                </Button>
              )}
            </div>
          </div>
          {issuesOpen && issues.length > 0 && (
            <ul
              aria-label="Editor validation issues"
              className="max-h-40 divide-y overflow-y-auto border-b bg-muted/20"
            >
              {issues.map((issue) => (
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
                    className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-left text-xs transition-colors hover:bg-accent/70 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {issue.severity === "error" ? (
                        <AlertCircle
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-destructive"
                        />
                      ) : (
                        <AlertTriangle
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-amber-600"
                        />
                      )}
                      <span className="shrink-0 rounded border bg-background px-1.5 py-0.5 font-medium text-foreground">
                        {issue.triggerLabel}
                      </span>
                      <span className="truncate text-foreground">{issue.message}</span>
                    </span>
                    <span className="shrink-0 font-medium text-muted-foreground">Focus</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div
            className={`relative h-[560px] min-w-0 lg:min-h-[560px] lg:flex-1 lg:h-auto [&>.injectionDiv]:h-full [&>.injectionDiv]:w-full ${
              canvasTheme === "dark" ? "disblock-dark-canvas" : ""
            }`}
            ref={container}
          />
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
            onClose={() => setSearchMode(null)}
            onInsertBlock={handleInsertCatalogBlock}
            onInsertSnippet={handleInsertSnippet}
            onFocusBlock={handleFocusWorkspaceBlock}
          />
        )}
        {outlineOpen && (
          <WorkspaceOutlineDialog
            open={outlineOpen}
            outline={outline}
            usage={usage}
            onClose={() => setOutlineOpen(false)}
            onFocusBlock={handleFocusWorkspaceBlock}
            onCreateMissingTarget={handleCreateMissingTarget}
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
            onRestored={handleRestoredVersion}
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
          />
        )}
        {embedBuilderOpen && (
          <EmbedBuilderDialog
            open={embedBuilderOpen}
            bot={bot}
            resources={resources}
            onClose={() => setEmbedBuilderOpen(false)}
            onInsertStack={handleInsertBuilderStack}
          />
        )}
      </Suspense>
      <Dialog
        open={extractSubflowBlockId !== null}
        onClose={() => setExtractSubflowBlockId(null)}
        title="Extract chain to Subflow"
        description="Move this block and everything connected below it into a reusable subflow."
        size="md"
      >
        <form onSubmit={handleConfirmExtractSubflow} className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Subflow name</span>
            <Input
              autoFocus
              value={extractSubflowName}
              onChange={(event) => setExtractSubflowName(event.target.value)}
              placeholder="audit_log"
            />
            <span className="block text-xs text-muted-foreground">
              Normalized ID:{" "}
              <code className="font-mono">{sanitizeName(extractSubflowName) || "helper"}</code>
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setExtractSubflowBlockId(null)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Extract subflow
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
