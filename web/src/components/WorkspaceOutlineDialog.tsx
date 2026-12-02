import { useState } from "react";
import { AlertCircle, Database, Layers, LocateFixed, Plus, Workflow } from "lucide-react";
import {
  type MissingTargetKind,
  type OutlineNodeId,
  type WorkspaceOutline,
  subflowNodeId,
  variableNodeId,
} from "../blocks/workspaceAnalysis.ts";
import { Button, Dialog } from "./ui.tsx";

type OutlineTab = "handlers" | "variables" | "orphans";

const ORPHAN_LABEL: Record<MissingTargetKind, string> = {
  missing_button_handler: "Unlinked button click ID",
  missing_select_handler: "Unlinked select menu ID",
  missing_modal_handler: "Unlinked modal ID",
  missing_subflow_def: "Missing subflow definition",
};

const ORPHAN_CREATE_LABEL: Record<MissingTargetKind, string> = {
  missing_button_handler: "Create button trigger",
  missing_select_handler: "Create select trigger",
  missing_modal_handler: "Create modal trigger",
  missing_subflow_def: "Create subflow",
};

/**
 * Structured navigator over handlers, reusable subflows, variables, and unlinked IDs.
 * `usage` maps subflow and variable nodes to the trigger blocks that reach them;
 * it is left out until the dependency graph has been computed.
 */
export function WorkspaceOutlineDialog({
  open,
  outline,
  usage,
  onClose,
  onFocusBlock,
  onCreateMissingTarget,
}: {
  open: boolean;
  outline: WorkspaceOutline;
  usage?: ReadonlyMap<OutlineNodeId, readonly string[]> | null;
  onClose: () => void;
  onFocusBlock: (blockId: string) => void;
  onCreateMissingTarget: (kind: MissingTargetKind, targetId: string) => void;
}) {
  const [tab, setTab] = useState<OutlineTab>("handlers");
  const handlerLabels = new Map(
    outline.handlers.map((handler) => [handler.blockId, handler.label]),
  );
  const usedBy = (node: OutlineNodeId) => {
    const triggers = usage?.get(node);
    if (!triggers) {
      return null;
    }
    return (
      <p className="text-xs text-muted-foreground">
        {triggers.length === 0
          ? "Not reached by any trigger"
          : `Used by ${triggers.map((id) => handlerLabels.get(id) ?? id).join(", ")}`}
      </p>
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Workspace outline"
      description="Inspect all triggers, reusable subflows, variables, and unlinked button/menu/modal targets."
      size="xl"
    >
      <div className="space-y-4">
        <div role="tablist" aria-label="Outline sections" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "handlers"}
            onClick={() => setTab("handlers")}
            className={
              tab === "handlers"
                ? "inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                : "inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
            }
          >
            <Workflow className="size-3.5" aria-hidden="true" />
            Handlers & Subflows ({outline.handlers.length + outline.subflows.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "variables"}
            onClick={() => setTab("variables")}
            className={
              tab === "variables"
                ? "inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                : "inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
            }
          >
            <Database className="size-3.5" aria-hidden="true" />
            Variables ({outline.variables.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "orphans"}
            onClick={() => setTab("orphans")}
            className={
              tab === "orphans"
                ? "inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                : "inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
            }
          >
            <AlertCircle className="size-3.5" aria-hidden="true" />
            Unlinked targets ({outline.orphans.length})
          </button>
        </div>

        <div className="max-h-[55dvh] space-y-4 overflow-y-auto pr-1">
          {tab === "handlers" && (
            <>
              <section className="space-y-2">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Triggers ({outline.handlers.length})
                </h2>
                {outline.handlers.length === 0 ? (
                  <p className="rounded-lg border p-4 text-center text-sm text-muted-foreground">
                    No triggers yet. Drag a block from Triggers or apply a template.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {outline.handlers.map((handler) => (
                      <li
                        key={handler.blockId}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-foreground">{handler.label}</span>
                            {handler.disabled && (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                Disabled
                              </span>
                            )}
                            {handler.collapsed && (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                Collapsed
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {handler.actionCount} top-level step
                            {handler.actionCount === 1 ? "" : "s"}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            onFocusBlock(handler.blockId);
                            onClose();
                          }}
                        >
                          <LocateFixed className="size-3.5" aria-hidden="true" />
                          Focus
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="space-y-2">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  <Layers className="size-3.5" aria-hidden="true" />
                  Subflows ({outline.subflows.length})
                </h2>
                {outline.subflows.length === 0 ? (
                  <p className="rounded-lg border p-4 text-center text-xs text-muted-foreground">
                    No subflows defined yet. Add a subflow block from Flow to reuse actions.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {outline.subflows.map((subflow) => (
                      <li
                        key={subflow.blockId}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {subflow.name}
                          </span>
                          <p className="text-xs text-muted-foreground">
                            {subflow.actionCount} step{subflow.actionCount === 1 ? "" : "s"} ·{" "}
                            {subflow.callerCount} caller{subflow.callerCount === 1 ? "" : "s"}
                          </p>
                          {usedBy(subflowNodeId(subflow.name))}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            onFocusBlock(subflow.blockId);
                            onClose();
                          }}
                        >
                          <LocateFixed className="size-3.5" aria-hidden="true" />
                          Focus
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          {tab === "variables" && (
            <section className="space-y-2">
              {outline.variables.length === 0 ? (
                <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
                  No local, member, or server variables are used in this workspace yet.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {outline.variables.map((item) => (
                    <li
                      key={`${item.scope}:${item.name}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold">
                            {item.scope}:{item.name}
                          </code>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {item.writes} write{item.writes === 1 ? "" : "s"} · {item.reads} read
                          {item.reads === 1 ? "" : "s"}
                        </p>
                        {usedBy(variableNodeId(item.scope, item.name))}
                      </div>
                      {item.blockIds[0] && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            onFocusBlock(item.blockIds[0]!);
                            onClose();
                          }}
                        >
                          <LocateFixed className="size-3.5" aria-hidden="true" />
                          Focus
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {tab === "orphans" && (
            <section className="space-y-2">
              {outline.orphans.length === 0 ? (
                <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
                  Every button, select menu, modal, and subflow call has a matching handler.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {outline.orphans.map((orphan) => (
                    <li
                      key={`${orphan.kind}:${orphan.targetId}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                          {ORPHAN_LABEL[orphan.kind]}
                        </p>
                        <code className="font-mono text-xs font-semibold text-foreground">
                          {orphan.targetId}
                        </code>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            onFocusBlock(orphan.sourceBlockId);
                            onClose();
                          }}
                        >
                          Source
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            onCreateMissingTarget(orphan.kind, orphan.targetId);
                            onClose();
                          }}
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          {ORPHAN_CREATE_LABEL[orphan.kind]}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </Dialog>
  );
}
