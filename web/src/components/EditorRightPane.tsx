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
        "flex min-h-[280px] w-full flex-col border-t bg-[#1e1f22] text-[#f2f3f5] lg:min-h-0 lg:w-[390px] lg:shrink-0 lg:border-t-0 lg:border-l",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#18191c] px-2.5 py-2">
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
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "bg-[#5865f2] text-white"
                    : "text-[#b5bac1] hover:bg-white/10 hover:text-white",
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
            className="hidden cursor-pointer items-center rounded p-1 text-[#b5bac1] transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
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
            <div className="flex min-h-40 items-center justify-center p-4 text-xs text-[#b5bac1]">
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
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2 text-xs text-[#b5bac1]">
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
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-medium text-[#f2f3f5] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copiedJson ? (
                <>
                  <Check className="size-3 text-emerald-400" aria-hidden="true" />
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
            <div className="m-4 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100">
              Complete incomplete blocks to inspect compiled program JSON. {error}
            </div>
          ) : (
            <pre className="min-h-0 flex-1 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-[#dbdee1]">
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
                  className="mt-1 size-3 shrink-0 rounded-full ring-4 ring-white/5"
                  style={{ backgroundColor: selectedBlock.colour }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wide text-[#b5bac1] uppercase">
                    {selectedBlock.category}
                  </p>
                  <h2 className="mt-0.5 text-sm font-semibold text-white">{selectedBlock.label}</h2>
                  <code className="mt-1 block truncate font-mono text-[11px] text-[#b5bac1]">
                    {selectedBlock.type}
                  </code>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-xs leading-relaxed text-[#dbdee1]">
                <p className="font-medium text-[#f2f3f5]">
                  {selectedBlock.disabled ? "Disabled" : "Active"}
                </p>
                <p className="mt-1 text-[#b5bac1]">
                  {selectedBlock.description ||
                    "Use this block to define part of your bot's behavior."}
                </p>
              </div>

              {selectedBlock.capability && (
                <section
                  aria-label="Discord capability"
                  className="rounded-lg border border-indigo-300/20 bg-indigo-400/10 p-3 text-xs text-[#dbdee1]"
                >
                  <p className="font-semibold text-indigo-100">Discord capability</p>
                  <p className="mt-1 text-[#b5bac1]">
                    {capabilityTransportLabel(selectedBlock.capability.transport)} ·{" "}
                    {selectedBlock.capability.resource}
                  </p>
                  <code className="mt-2 block break-words font-mono text-[10px] text-indigo-100">
                    {selectedBlock.capability.event ?? selectedBlock.capability.endpoint}
                  </code>
                  {selectedBlock.capability.intents.length > 0 && (
                    <p className="mt-2 text-[#b5bac1]">
                      Intents: {selectedBlock.capability.intents.join(", ")}
                    </p>
                  )}
                  {selectedBlock.capability.permissions.length > 0 && (
                    <p className="mt-1 text-[#b5bac1]">
                      Permissions: {selectedBlock.capability.permissions.join(", ")}
                    </p>
                  )}
                  {selectedBlock.capability.privileged && (
                    <p className="mt-2 text-amber-200">
                      Privileged intent required in the Discord Developer Portal.
                    </p>
                  )}
                  {selectedBlock.capability.limits && (
                    <p className="mt-2 text-[#b5bac1]">{selectedBlock.capability.limits}</p>
                  )}
                  {selectedBlock.capability.data.length > 0 && (
                    <p className="mt-2 text-[#b5bac1]">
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
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#f2f3f5] transition-colors hover:bg-white/10"
                  >
                    <CopyPlus className="size-3.5" aria-hidden="true" />
                    Duplicate
                  </button>
                )}
                {onToggleBlockEnabled && (
                  <button
                    type="button"
                    onClick={() => onToggleBlockEnabled(selectedBlock.blockId)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#f2f3f5] transition-colors hover:bg-white/10"
                  >
                    <Power className="size-3.5" aria-hidden="true" />
                    {selectedBlock.disabled ? "Enable" : "Disable"}
                  </button>
                )}
                {selectedBlock.canRun && onTestBlock && (
                  <button
                    type="button"
                    onClick={() => onTestBlock(selectedBlock.blockId)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#5865f2] px-2.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#4752c4] sm:col-span-2"
                  >
                    <Play className="size-3.5" aria-hidden="true" />
                    Test this trigger
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-48 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-white/15 p-6 text-center">
              <CircleDot className="size-5 text-[#b5bac1]" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-medium text-[#f2f3f5]">No block selected</h2>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#b5bac1]">
                Select a block on the canvas to inspect it and access quick actions.
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
