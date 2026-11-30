import * as Blockly from "blockly";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  History,
  Keyboard,
  LayoutGrid,
  LayoutTemplate,
  Loader2,
  LocateFixed,
  Maximize2,
  Redo2,
  RefreshCw,
  Save,
  Search,
  Undo2,
} from "lucide-react";
import { useBlocker, useSearchParams } from "react-router";
import { ApiError, api } from "../api.ts";
import { createTheme, registerBlocks, starterWorkspace, toolbox } from "../blocks/blocks.ts";
import {
  type BlockCatalogEntry,
  type WorkspaceBlockSummary,
  duplicateSelectedBlock,
  insertCatalogBlock,
  listWorkspaceBlocks,
  toggleSelectedBlockEnabled,
} from "../blocks/catalog.ts";
import { setDiscordPickerResources } from "../blocks/discordPicker.ts";
import { type BotTemplate, hasCustomWorkspaceBlocks, insertTemplate } from "../blocks/templates.ts";
import {
  GenerateError,
  type MissingIntent,
  findMissingIntents,
  generateProgram,
  generateProgramWithMap,
  resolveErrorBlockId,
} from "../blocks/generate.ts";
import { type EditorIssue, validateWorkspace } from "../blocks/validate.ts";
import { buttonClass } from "../lib/styles.ts";
import type { BotDetail, BotIntents, BotResources, Program, RestoredProgram } from "../types.ts";
import { type BlockSearchMode, BlockSearchDialog } from "./BlockSearchDialog.tsx";
import { DiscordPreview } from "./DiscordPreview.tsx";
import { HistoryDialog } from "./HistoryDialog.tsx";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";
import { TemplateDialog } from "./TemplateDialog.tsx";
import { Button } from "./ui.tsx";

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

type PreviewState = { program: Program | null; error: string | null };

const INTENT_WARNING_ID = "disblock_intent";
const SAVE_WARNING_ID = "disblock_save";
const VALIDATION_WARNING_ID = "disblock_validation";

function hasBlocks(workspace: object): boolean {
  return "blocks" in workspace;
}

function focusWarningBlock(editor: Blockly.WorkspaceSvg, block: Blockly.BlockSvg) {
  Blockly.common.setSelected(block);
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

export function Editor({
  bot,
  onSaved,
}: {
  bot: BotDetail;
  onSaved: (workspace: object, program: Program) => void;
}) {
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
  const [preview, setPreview] = useState<PreviewState>({ program: null, error: null });
  const [issues, setIssues] = useState<EditorIssue[]>([]);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [templatesOpen, setTemplatesOpen] = useState(() => searchParams.get("templates") === "1");
  const [hasCustomBlocks, setHasCustomBlocks] = useState(false);
  const [searchMode, setSearchMode] = useState<BlockSearchMode | null>(null);
  const [workspaceBlocks, setWorkspaceBlocks] = useState<WorkspaceBlockSummary[]>([]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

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
      setPreview({ program: generateProgram(editor), error: null });
    } catch (error) {
      setPreview({
        program: null,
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
    const editor = Blockly.inject(element, {
      toolbox,
      theme: createTheme(),
      renderer: "zelos",
      trashcan: true,
      grid: { spacing: 24, length: 2, colour: "#e5e5e5", snap: true },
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

    editor.addChangeListener((event) => {
      if (event.isUiEvent) {
        return;
      }
      setDirty(
        JSON.stringify(Blockly.serialization.workspaces.save(editor)) !== savedSnapshot.current,
      );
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
      editor.dispose();
      workspace.current = null;
      setDiscordPickerResources(null);
      trackedIntentWarnings.clear();
      trackedValidationWarnings.clear();
      saveWarningBlock.current = null;
    };
  }, [bot.id, clearSaveWarning, syncIntentWarnings, syncPreview, syncValidationWarnings]);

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
    try {
      await api.saveProgram(bot.id, state, program);
      savedSnapshot.current = JSON.stringify(state);
      setDirty(false);
      setSave({ kind: "saved" });
      onSaved(state, program);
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
    insertCatalogBlock(editor, entry);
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
    Blockly.common.setSelected(block);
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

      if (
        templatesOpen ||
        searchMode !== null ||
        shortcutsOpen ||
        historyOpen ||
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
  }, [historyOpen, openBlockSearch, saveProgram, searchMode, shortcutsOpen, templatesOpen]);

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
      setHasCustomBlocks(hasCustomWorkspaceBlocks(editor));
      setDirty(
        JSON.stringify(Blockly.serialization.workspaces.save(editor)) !== savedSnapshot.current,
      );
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
      loadWorkspaceIntoEditor(restored.workspace, true, restored.program);
    },
    [loadWorkspaceIntoEditor],
  );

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
  const errorCount = useMemo(
    () => issues.filter((issue) => issue.severity === "error").length,
    [issues],
  );
  const warningCount = issues.length - errorCount;

  return (
    <div className="flex min-h-[560px] flex-1 flex-col overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b px-4 py-3">
        <div>
          <h3 className="font-semibold">Block editor</h3>
          <p className="text-sm text-muted-foreground">
            Drag a trigger from the left, or start from a template. Messages accept{" "}
            <code className="text-xs">{"{user}"}</code>,{" "}
            <code className="text-xs">{"{option.NAME}"}</code>,{" "}
            <code className="text-xs">{"{selected}"}</code> and saved variables like{" "}
            <code className="text-xs">{"{member:points}"}</code>.
          </p>
        </div>
        <div className="flex items-center gap-3">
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
            History
          </Button>
          <Button variant="outline" onClick={openTemplates} disabled={busy}>
            <LayoutTemplate />
            Templates
          </Button>
          <Button onClick={saveProgram} disabled={busy || !dirty}>
            {busy ? <Loader2 className="animate-spin" /> : <Save />}
            {save.kind === "checking"
              ? "Checking intents…"
              : save.kind === "saving"
                ? "Saving…"
                : "Save"}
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
      <div className="flex min-h-0 flex-col lg:flex-1 lg:flex-row">
        <div className="flex min-w-0 flex-col lg:flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => openBlockSearch("add")}
                title="Find and insert a block (⌘K / Ctrl+K)"
              >
                <Search />
                Find block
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
                Jump
              </Button>
              {issues.length === 0 ? (
                <span className="inline-flex items-center gap-1 px-2 text-xs text-green-700">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  Valid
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
            className="relative h-[560px] min-w-0 lg:min-h-[560px] lg:flex-1 lg:h-auto [&>.injectionDiv]:h-full [&>.injectionDiv]:w-full"
            ref={container}
          />
        </div>
        <DiscordPreview bot={bot} program={preview.program} error={preview.error} />
      </div>
      <BlockSearchDialog
        open={searchMode !== null}
        initialMode={searchMode ?? "add"}
        workspaceBlocks={workspaceBlocks}
        onClose={() => setSearchMode(null)}
        onInsertBlock={handleInsertCatalogBlock}
        onFocusBlock={handleFocusWorkspaceBlock}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <HistoryDialog
        open={historyOpen}
        botId={bot.id}
        dirty={dirty}
        onClose={() => setHistoryOpen(false)}
        onLoadDraft={handleLoadDraftVersion}
        onRestored={handleRestoredVersion}
      />
      <TemplateDialog
        open={templatesOpen}
        onClose={closeTemplates}
        onApply={applyTemplate}
        hasCustomBlocks={hasCustomBlocks}
        intents={intentsState.kind === "ready" ? intentsState.intents : null}
        resources={resources}
      />
    </div>
  );
}
