import { Suspense, lazy, useState } from "react";
import { Braces, Check, Copy, Eye, PanelRightClose, Play } from "lucide-react";
import type { ProgramMap } from "../blocks/generate.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Bot as BotRecord, BotResources, Program } from "../types.ts";
import { DiscordPreview } from "./DiscordPreview.tsx";

const FlowSimulator = lazy(() =>
  import("./FlowSimulator.tsx").then((mod) => ({ default: mod.FlowSimulator })),
);

export type RightPaneTab = "preview" | "simulate" | "json";

const TABS: Array<{ id: RightPaneTab; label: string; icon: typeof Eye }> = [
  { id: "preview", label: "Preview", icon: Eye },
  { id: "simulate", label: "Simulate", icon: Play },
  { id: "json", label: "JSON", icon: Braces },
];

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
  className?: string;
}) {
  const { copy } = useI18n();
  const [internalTab, setInternalTab] = useState<RightPaneTab>("preview");
  const [copiedJson, setCopiedJson] = useState(false);

  const tabLabel = (id: RightPaneTab) => {
    if (id === "preview") return copy.editor.preview;
    if (id === "simulate") return copy.editor.simulate;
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
    </aside>
  );
}
