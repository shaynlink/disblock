import { type ReactNode, Suspense, lazy, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  CircleDot,
  Copy,
  CopyPlus,
  Eye,
  PanelRightClose,
  Play,
  Power,
  Star,
} from "lucide-react";
import type { WorkspaceBlockSummary } from "../blocks/catalog.ts";
import type { Plan } from "../api.ts";
import {
  capabilityTransportLabel,
  type DiscordCapability,
  requiresPaidPlan,
} from "../blocks/discordCapabilities.ts";
import type { ProgramMap } from "../blocks/generate.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { blockDocsPath } from "../data/publicRoutes.ts";
import { appButtonClass, cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";
import type { Bot as BotRecord, BotResources, Program } from "../types.ts";
import { getPreviewMessages } from "../blocks/preview.ts";
import { planWatermark } from "../blocks/watermark.ts";
import { lacksGateway } from "../lib/plan.ts";
import { costLabelForBlock } from "../blocks/editorCost.ts";
import type { StaticValuePreview } from "../blocks/valuePreview.ts";
import { DiscordPreview } from "./DiscordPreview.tsx";
import { Button, Notice, Segmented } from "./ui.tsx";
import { Tag } from "./Tag.tsx";
import { translated } from "../i18n/catalog.ts";

const FlowSimulator = lazy(() =>
  import("./FlowSimulator.tsx").then((mod) => ({ default: mod.FlowSimulator })),
);

export type RightPaneTab = "preview" | "simulate" | "json" | "block";

/** "json" is the Preview tab showing the compiled program instead of Discord messages. */
const TABS: Array<{ id: Exclude<RightPaneTab, "json">; icon: typeof Eye }> = [
  { id: "preview", icon: Eye },
  { id: "simulate", icon: Play },
  { id: "block", icon: CircleDot },
];

const PREVIEW_VIEWS: ReadonlyArray<{ value: "preview" | "json"; label: ReactNode }> = [
  { value: "preview", label: "Discord" },
  { value: "json", label: "JSON" },
];

export interface SelectedBlockDetails extends WorkspaceBlockSummary {
  description: string;
  canRun: boolean;
  capability?: DiscordCapability;
  valuePreview?: StaticValuePreview | null;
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
  plan = null,
  onUpgrade,
  isFavorite = false,
  alias,
  onToggleFavorite,
  onSaveAlias,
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
  /** The bot's plan, once known. */
  plan?: Plan | null;
  onUpgrade?: () => void;
  isFavorite?: boolean;
  alias?: string;
  onToggleFavorite?: (blockType: string) => void;
  onSaveAlias?: (blockType: string, alias: string) => void;
  className?: string;
}) {
  const { copy, locale } = useI18n();
  const say = useSay();
  const text = copy.editor.inspector;
  const docsCategory = selectedBlock?.category ?? null;
  const [internalTab, setInternalTab] = useState<RightPaneTab>("preview");
  const [copiedJson, setCopiedJson] = useState(false);

  const tabLabel = (id: Exclude<RightPaneTab, "json">) => {
    if (id === "preview") return copy.editor.preview;
    if (id === "simulate") return copy.editor.simulate;
    return copy.editor.block;
  };

  const currentTab = activeTab ?? internalTab;
  const selectTab = (tab: RightPaneTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const watermark = useMemo(() => planWatermark(plan), [plan]);
  const formattedJson = program ? JSON.stringify(program, null, 2) : "";
  const previewCount = program && !error ? getPreviewMessages(program, programMap).length : 0;
  const blockCost = selectedBlock ? costLabelForBlock(selectedBlock.type) : null;
  const programSummary = program
    ? text.programSummary(program.handlers.length, program.subflows?.length ?? 0)
    : text.noProgram;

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
      aria-label={text.label}
      className={cn(
        "flex min-h-[420px] w-full flex-col border-t bg-surface-1 text-ink lg:min-h-0 lg:w-[400px] lg:shrink-0 lg:border-t-0 lg:border-l",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-2">
        <div role="tablist" aria-label={text.tabsLabel} className="flex items-center gap-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = currentTab === tab.id || (tab.id === "preview" && currentTab === "json");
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
            className="hidden size-7 cursor-pointer items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink lg:inline-flex"
          >
            <PanelRightClose className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {(currentTab === "preview" || currentTab === "json") && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
            <Segmented<"preview" | "json">
              label={text.formatLabel}
              value={currentTab}
              onChange={selectTab}
              options={PREVIEW_VIEWS}
            />
            {currentTab === "preview" ? (
              <span className="text-[11px] text-ink-muted">
                {program && !error ? text.sampleMessages(previewCount) : ""}
              </span>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-ink-muted">{programSummary}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void copyJson()}
                  disabled={!program || Boolean(error)}
                >
                  {copiedJson ? <Check className="text-spark-ink" /> : <Copy />}
                  {copiedJson ? text.copied : text.copyJson}
                </Button>
              </div>
            )}
          </div>
          {currentTab === "preview" ? (
            <DiscordPreview
              bot={bot}
              program={program}
              programMap={programMap}
              error={error}
              onFocusBlock={onFocusBlock}
              watermark={watermark}
              onUpgrade={onUpgrade}
              embedded
            />
          ) : error ? (
            <div className="p-4">
              <Notice tone="warning" title={text.nothingCompiled}>
                {text.nothingCompiledBody} {error}
              </Notice>
            </div>
          ) : (
            <pre className="min-h-0 flex-1 overflow-auto bg-surface-0 p-3.5 font-mono text-[11px] leading-relaxed text-ink">
              {formattedJson || "{}"}
            </pre>
          )}
        </div>
      )}

      {currentTab === "simulate" && (
        <Suspense
          fallback={
            <div className="flex min-h-40 flex-1 items-center justify-center p-4 text-xs text-ink-muted">
              {text.loadingSimulator}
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
            watermark={watermark}
          />
        </Suspense>
      )}

      {currentTab === "block" && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
          {selectedBlock ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <span
                  className="mt-0.5 size-8 shrink-0 rounded-md border border-black/10"
                  style={{ backgroundColor: selectedBlock.colour }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Tag>
                      {
                        translated(BLOCK_REFERENCE_COPY, "blockReference", locale).categories[
                          selectedBlock.category
                        ].name
                      }
                    </Tag>
                    <Tag tone={selectedBlock.disabled ? "warning" : "accent"}>
                      {selectedBlock.disabled ? text.disabled : text.active}
                    </Tag>
                  </div>
                  <h2 className="mt-1.5 font-display text-base leading-5 font-semibold text-ink">
                    {alias || selectedBlock.label}
                  </h2>
                  {alias && <p className="mt-0.5 text-xs text-ink-muted">{selectedBlock.label}</p>}
                  <code className="mt-0.5 block truncate font-mono text-[11px] text-ink-muted">
                    {selectedBlock.type}
                  </code>
                </div>
              </div>

              <p className="text-[13px] leading-[19px] text-ink-muted">
                {selectedBlock.description || text.defaultDescription}
              </p>

              <div className="flex flex-wrap gap-2">
                {selectedBlock.canRun && onTestBlock && (
                  <Button size="sm" onClick={() => onTestBlock(selectedBlock.blockId)}>
                    <Play />
                    {text.testTrigger}
                  </Button>
                )}
                {onDuplicateBlock && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onDuplicateBlock(selectedBlock.blockId)}
                  >
                    <CopyPlus />
                    {text.duplicate}
                  </Button>
                )}
                {onToggleBlockEnabled && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onToggleBlockEnabled(selectedBlock.blockId)}
                  >
                    <Power />
                    {selectedBlock.disabled ? text.enable : text.disable}
                  </Button>
                )}
                {onToggleFavorite && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onToggleFavorite(selectedBlock.type)}
                    aria-pressed={isFavorite}
                  >
                    <Star className={isFavorite ? "fill-current" : undefined} />
                    {isFavorite
                      ? say("Unfavorite", "Retirer des favoris")
                      : say("Favorite", "Ajouter aux favoris")}
                  </Button>
                )}
                {docsCategory && (
                  // A new tab, so the editor and its unsaved changes stay open.
                  <a
                    href={blockDocsPath(locale, docsCategory, selectedBlock.type)}
                    target="_blank"
                    rel="noopener"
                    className={appButtonClass("outline", "sm")}
                  >
                    <BookOpen />
                    {copy.plans.blockDocs}
                  </a>
                )}
              </div>

              {onSaveAlias && (
                <form
                  className="rounded-lg border border-line bg-surface-2 p-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const value = new FormData(event.currentTarget).get("alias");
                    onSaveAlias(selectedBlock.type, typeof value === "string" ? value : "");
                  }}
                >
                  <label
                    className="block text-xs font-semibold text-ink"
                    htmlFor={`alias-${selectedBlock.blockId}`}
                  >
                    {say("Palette alias", "Nom dans la palette")}
                  </label>
                  <div className="mt-2 flex gap-2">
                    <input
                      id={`alias-${selectedBlock.blockId}`}
                      name="alias"
                      key={`${selectedBlock.type}:${alias ?? ""}`}
                      defaultValue={alias ?? ""}
                      maxLength={60}
                      placeholder={say("e.g. Announce", "par ex. Annoncer")}
                      className="h-8 min-w-0 flex-1 rounded-md border border-line-control bg-surface-1 px-2 text-xs text-ink"
                    />
                    <Button type="submit" variant="outline" size="sm">
                      {say("Save", "Enregistrer")}
                    </Button>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-4 text-ink-muted">
                    {say(
                      "Shown in the block palette and search only.",
                      "Affiché seulement dans la palette et la recherche de blocs.",
                    )}
                  </p>
                </form>
              )}

              {selectedBlock.valuePreview && (
                <section
                  aria-label={say("Calculated value", "Valeur calculée")}
                  className="overflow-hidden rounded-lg border border-line bg-surface-2"
                >
                  <h3 className="border-b border-line px-3 py-2 text-xs font-semibold text-ink">
                    {say("Calculated value", "Valeur calculée")}
                  </h3>
                  {"value" in selectedBlock.valuePreview ? (
                    <pre className="overflow-x-auto p-3 font-mono text-xs text-spark-ink">
                      {JSON.stringify(selectedBlock.valuePreview.value, null, 2)}
                    </pre>
                  ) : (
                    <p className="p-3 text-xs leading-relaxed text-ink-muted">
                      {selectedBlock.valuePreview.reason}
                    </p>
                  )}
                </section>
              )}

              {blockCost && (
                <section
                  aria-label={say("API cost", "Coût en API")}
                  className="rounded-lg border border-line bg-surface-2 p-3"
                >
                  <h3 className="text-xs font-semibold text-ink">
                    {say("API cost & limit", "Coût et limite d'API")}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{blockCost}</p>
                </section>
              )}

              {selectedBlock.capability && (
                <section
                  aria-label={text.capability}
                  className="overflow-hidden rounded-lg border border-line bg-surface-2"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                    <h3 className="text-xs font-semibold text-ink">{text.capability}</h3>
                    <Tag tone="info">
                      {capabilityTransportLabel(selectedBlock.capability.transport, locale)}
                    </Tag>
                  </div>
                  <dl className="divide-y divide-line text-xs">
                    <CapabilityRow label={copy.plans.inspectorTitle}>
                      {requiresPaidPlan(selectedBlock.type) ? (
                        <Tag tone="accent">{copy.plans.inspectorPaid}</Tag>
                      ) : (
                        copy.plans.inspectorEveryPlan
                      )}
                    </CapabilityRow>
                    <CapabilityRow label={text.resource}>
                      {selectedBlock.capability.resource}
                    </CapabilityRow>
                    <CapabilityRow
                      label={selectedBlock.capability.event ? text.event : text.endpoint}
                    >
                      <code className="font-mono text-[11px] break-words">
                        {selectedBlock.capability.event ?? selectedBlock.capability.endpoint}
                      </code>
                    </CapabilityRow>
                    {selectedBlock.capability.intents.length > 0 && (
                      <CapabilityRow label={text.intents}>
                        {selectedBlock.capability.intents.join(", ")}
                      </CapabilityRow>
                    )}
                    {selectedBlock.capability.permissions.length > 0 && (
                      <CapabilityRow label={text.permissions}>
                        {selectedBlock.capability.permissions.join(", ")}
                      </CapabilityRow>
                    )}
                    {selectedBlock.capability.data.length > 0 && (
                      <CapabilityRow label={text.data}>
                        {selectedBlock.capability.data.join(", ")}
                      </CapabilityRow>
                    )}
                    {selectedBlock.capability.limits && (
                      <CapabilityRow label={text.limits}>
                        {selectedBlock.capability.limits}
                      </CapabilityRow>
                    )}
                  </dl>
                  {plan && lacksGateway(plan) && requiresPaidPlan(selectedBlock.type) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-spark-soft px-3 py-2 text-xs text-ink">
                      <span>{copy.plans.inspectorLocked(copy.plans.names[plan])}</span>
                      {onUpgrade && (
                        <Button variant="outline" size="sm" onClick={onUpgrade}>
                          {copy.plans.upgradeBot}
                        </Button>
                      )}
                    </div>
                  )}
                  {selectedBlock.capability.privileged && (
                    <p className="border-t border-line bg-warning-soft px-3 py-2 text-xs text-ink">
                      {text.privileged}
                    </p>
                  )}
                </section>
              )}
            </div>
          ) : (
            <div className="flex min-h-48 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-line-strong p-6 text-center">
              <CircleDot className="size-5 text-ink-muted" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-medium text-ink">{text.noBlock}</h2>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-muted">
                {text.noBlockBody}
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

function CapabilityRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-2 px-3 py-1.5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
