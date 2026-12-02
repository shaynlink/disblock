import { Suspense, lazy, useState } from "react";
import {
  Braces,
  Check,
  CircleDot,
  Copy,
  CopyPlus,
  Eye,
  PanelRightClose,
  Play,
  Power,
} from "lucide-react";
import type { WorkspaceBlockSummary } from "../blocks/catalog.ts";
import { capabilityTransportLabel, type DiscordCapability } from "../blocks/discordCapabilities.ts";
import type { ProgramMap } from "../blocks/generate.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Bot as BotRecord, BotResources, Program } from "../types.ts";
import { DiscordPreview } from "./DiscordPreview.tsx";

const FlowSimulator = lazy(() =>
  import("./FlowSimulator.tsx").then((mod) => ({ default: mod.FlowSimulator })),
);

export type RightPaneTab = "preview" | "simulate" | "json" | "block";

const TABS: Array<{ id: RightPaneTab; label: string; icon: typeof Eye }> = [
  { id: "preview", label: "Preview", icon: Eye },
  { id: "simulate", label: "Simulate", icon: Play },
  { id: "json", label: "JSON", icon: Braces },
  { id: "block", label: "Block", icon: CircleDot },
];

export interface SelectedBlockDetails extends WorkspaceBlockSummary {
  description: string;
  canRun: boolean;
  capability?: DiscordCapability;
}

/**
 * Multi-tabbed right panel for live Discord message previews, flow simulation, and generated JSON.
 */
export function EditorRightPane({
  bot,
  program,
  programMap,
  error,
  resources,
  onToggleCollapse,
  activeTab,
  onTabChange,
  simulatorFocus,
  onFocusBlock,
  selectedBlock,
  onDuplicateBlock,
  onToggleBlockEnabled,
  onTestBlock,
  className,
}: {
  bot: BotRecord;
  program: Program | null;
  programMap?: ProgramMap | null;
  error: string | null;
  resources?: BotResources | null;
  onToggleCollapse?: () => void;
  activeTab?: RightPaneTab;
  onTabChange?: (tab: RightPaneTab) => void;
  simulatorFocus?: { handlerIndex: number; key: number } | null;
  onFocusBlock?: (blockId: string) => void;
  selectedBlock?: SelectedBlockDetails | null;
  onDuplicateBlock?: (blockId: string) => void;
  onToggleBlockEnabled?: (blockId: string) => void;
  onTestBlock?: (blockId: string) => void;
  className?: string;
}) {
  const { copy } = useI18n();
  const [internalTab, setInternalTab] = useState<RightPaneTab>("preview");
  const [copiedJson, setCopiedJson] = useState(false);

  const tabLabel = (id: RightPaneTab) => {
    if (id === "preview") return copy.editor.preview;
    if (id === "simulate") return copy.editor.simulate;
    if (id === "block") return copy.editor.block;
    return copy.editor.json;
  };

  const currentTab = activeTab ?? internalTab;
  const selectTab = (tab: RightPaneTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const formattedJson = program ? JSON.stringify(program, null, 2) : "";

  const copyJson = async () => {
    if (!formattedJson || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard write may fail without secure context or permissions.
    }
  };

  return (
    <aside
      className={cn(
        "flex min-h-[280px] w-full flex-col border-t bg-surface-1 text-ink lg:min-h-0 lg:w-[390px] lg:shrink-0 lg:border-t-0 lg:border-l",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-1 px-2">
        <div role="tablist" aria-label="Inspector tabs" className="flex items-center gap-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(tab.id)}
                className={cn(
                  "relative inline-flex h-10 cursor-pointer items-center gap-1.5 px-2.5 text-[13px] leading-[18px] font-medium transition-colors",
                  active
                    ? "text-ink after:absolute after:inset-x-1.5 after:-bottom-px after:h-0.5 after:rounded-t-[2px] after:bg-spark-ink"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {tabLabel(tab.id)}
              </button>
            );
          })}
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={copy.editor.hideRightPanel}
            aria-label={copy.editor.hideRightPanel}
            className="hidden cursor-pointer items-center rounded p-1 text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink lg:inline-flex"
          >
            <PanelRightClose className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {currentTab === "preview" && (
        <DiscordPreview
          bot={bot}
          program={program}
          programMap={programMap}
          error={error}
          onFocusBlock={onFocusBlock}
          embedded
        />
      )}

      {currentTab === "simulate" && (
        <Suspense
          fallback={
            <div className="flex min-h-40 items-center justify-center p-4 text-xs text-ink-muted">
              Loading simulator…
            </div>
          }
        >
          <FlowSimulator
            key={simulatorFocus?.key ?? 0}
            bot={bot}
            program={program}
            programMap={programMap}
            resources={resources}
            error={error}
            initialHandlerIndex={simulatorFocus?.handlerIndex ?? 0}
            autoRunOnMount={Boolean(simulatorFocus)}
            onFocusBlock={onFocusBlock}
          />
        </Suspense>
      )}

      {currentTab === "json" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2 text-xs text-ink-muted">
            <span>
              {program
                ? `${program.handlers.length} handler${program.handlers.length === 1 ? "" : "s"}${
                    program.subflows?.length
                      ? ` • ${program.subflows.length} subflow${program.subflows.length === 1 ? "" : "s"}`
                      : ""
                  }`
                : "No compiled program"}
            </span>
            <button
              type="button"
              onClick={() => void copyJson()}
              disabled={!program}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-line-strong bg-surface-2 px-2 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copiedJson ? (
                <>
                  <Check className="size-3 text-spark-ink" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3" aria-hidden="true" />
                  Copy JSON
                </>
              )}
            </button>
          </div>
          {error ? (
            <div className="m-4 rounded-lg border bg-warning-soft p-3 text-xs text-ink">
              Complete incomplete blocks to inspect compiled program JSON. {error}
            </div>
          ) : (
            <pre className="min-h-0 flex-1 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-ink">
              {formattedJson || "{}"}
            </pre>
          )}
        </div>
      )}

      {currentTab === "block" && (
        <div className="flex min-h-0 flex-1 flex-col p-4">
          {selectedBlock ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <span
                  className="mt-1 size-3 shrink-0 rounded-full ring-4 ring-line"
                  style={{ backgroundColor: selectedBlock.colour }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wide text-ink-muted uppercase">
                    {selectedBlock.category}
                  </p>
                  <h2 className="mt-0.5 text-sm font-semibold text-ink">{selectedBlock.label}</h2>
                  <code className="mt-1 block truncate font-mono text-[11px] text-ink-muted">
                    {selectedBlock.type}
                  </code>
                </div>
              </div>

              <div className="rounded-lg border border-line bg-surface-2 p-3 text-xs leading-relaxed text-ink">
                <p className="font-medium text-ink">
                  {selectedBlock.disabled ? "Disabled" : "Active"}
                </p>
                <p className="mt-1 text-ink-muted">
                  {selectedBlock.description ||
                    "Use this block to define part of your bot's behavior."}
                </p>
              </div>

              {selectedBlock.capability && (
                <section
                  aria-label="Discord capability"
                  className="rounded-lg border bg-info-soft p-3 text-xs text-ink"
                >
                  <p className="font-semibold text-ink">Discord capability</p>
                  <p className="mt-1 text-ink-muted">
                    {capabilityTransportLabel(selectedBlock.capability.transport)} ·{" "}
                    {selectedBlock.capability.resource}
                  </p>
                  <code className="mt-2 block break-words font-mono text-[10px] text-ink">
                    {selectedBlock.capability.event ?? selectedBlock.capability.endpoint}
                  </code>
                  {selectedBlock.capability.intents.length > 0 && (
                    <p className="mt-2 text-ink-muted">
                      Intents: {selectedBlock.capability.intents.join(", ")}
                    </p>
                  )}
                  {selectedBlock.capability.permissions.length > 0 && (
                    <p className="mt-1 text-ink-muted">
                      Permissions: {selectedBlock.capability.permissions.join(", ")}
                    </p>
                  )}
                  {selectedBlock.capability.privileged && (
                    <p className="mt-2 text-warning">
                      Privileged intent required in the Discord Developer Portal.
                    </p>
                  )}
                  {selectedBlock.capability.limits && (
                    <p className="mt-2 text-ink-muted">{selectedBlock.capability.limits}</p>
                  )}
                  {selectedBlock.capability.data.length > 0 && (
                    <p className="mt-2 text-ink-muted">
                      Available data: {selectedBlock.capability.data.join(", ")}
                    </p>
                  )}
                </section>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                {onDuplicateBlock && (
                  <button
                    type="button"
                    onClick={() => onDuplicateBlock(selectedBlock.blockId)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface-2 px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-3"
                  >
                    <CopyPlus className="size-3.5" aria-hidden="true" />
                    Duplicate
                  </button>
                )}
                {onToggleBlockEnabled && (
                  <button
                    type="button"
                    onClick={() => onToggleBlockEnabled(selectedBlock.blockId)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface-2 px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-3"
                  >
                    <Power className="size-3.5" aria-hidden="true" />
                    {selectedBlock.disabled ? "Enable" : "Disable"}
                  </button>
                )}
                {selectedBlock.canRun && onTestBlock && (
                  <button
                    type="button"
                    onClick={() => onTestBlock(selectedBlock.blockId)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-spark-edge bg-spark px-2.5 py-2 text-xs font-semibold text-on-spark shadow-base transition-colors hover:bg-spark-hover sm:col-span-2"
                  >
                    <Play className="size-3.5" aria-hidden="true" />
                    Test this trigger
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-48 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-line-strong p-6 text-center">
              <CircleDot className="size-5 text-ink-muted" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-medium text-ink">No block selected</h2>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-muted">
                Select a block on the canvas to inspect it and access quick actions.
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
