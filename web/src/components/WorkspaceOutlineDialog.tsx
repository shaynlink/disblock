import { type FormEvent, useId, useState } from "react";
import { AlertCircle, Database, Layers, LocateFixed, Pencil, Plus, Workflow } from "lucide-react";
import { sanitizeVariable } from "../blocks/blocks.ts";
import type { RenameVariableResult } from "../blocks/variableRefactor.ts";
import {
  type MissingTargetKind,
  type OutlineNodeId,
  type WorkspaceOutline,
  subflowNodeId,
  variableNodeId,
} from "../blocks/workspaceAnalysis.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Scope } from "../types.ts";
import { Button, Dialog, Input } from "./ui.tsx";

export type OutlineTab = "handlers" | "variables" | "orphans";

export interface VariableRef {
  scope: Scope;
  name: string;
}

/** The inline form that renames one variable everywhere the workspace uses it. */
function RenameVariableForm({
  variable,
  onRename,
  onDone,
  onCancel,
}: {
  variable: VariableRef;
  onRename: (scope: Scope, from: string, to: string) => RenameVariableResult;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const copy = useI18n().copy.editor.rename;
  const inputId = useId();
  const errorId = useId();
  const [value, setValue] = useState(variable.name);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = onRename(variable.scope, variable.name, value);
    if (result.ok) {
      onDone(copy.done(variable.name, value, result.blocks, result.placeholders));
      return;
    }
    setError(
      result.reason === "taken"
        ? copy.taken(value)
        : result.reason === "unchanged"
          ? copy.unchanged
          : copy.invalid,
    );
  };

  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1 space-y-1">
        <label htmlFor={inputId} className="text-xs font-medium text-ink-muted">
          {copy.fieldLabel(`${variable.scope}:${variable.name}`)}
        </label>
        <Input
          id={inputId}
          value={value}
          autoFocus
          spellCheck={false}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            setValue(sanitizeVariable(event.target.value));
            setError(null);
          }}
          className="font-mono"
        />
      </div>
      <Button type="submit" size="sm">
        {copy.submit}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
        {copy.cancel}
      </Button>
      {error && (
        <p id={errorId} role="alert" className="w-full text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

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
  onRenameVariable,
  initialRename = null,
}: {
  open: boolean;
  outline: WorkspaceOutline;
  usage?: ReadonlyMap<OutlineNodeId, readonly string[]> | null;
  onClose: () => void;
  onFocusBlock: (blockId: string) => void;
  onCreateMissingTarget: (kind: MissingTargetKind, targetId: string) => void;
  onRenameVariable: (scope: Scope, from: string, to: string) => RenameVariableResult;
  /** Opens on the Variables tab with this variable's rename form, from a block's menu. */
  initialRename?: VariableRef | null;
}) {
  const { rename: renameCopy, outlineDialog: text } = useI18n().copy.editor;
  const [tab, setTab] = useState<OutlineTab>(initialRename ? "variables" : "handlers");
  const [renaming, setRenaming] = useState<VariableRef | null>(initialRename);
  const [renamed, setRenamed] = useState<string | null>(null);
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
          ? text.notReached
          : text.usedBy(triggers.map((id) => handlerLabels.get(id) ?? id).join(", "))}
      </p>
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={text.title}
      description={text.description}
      size="xl"
    >
      <div className="space-y-4">
        <div role="tablist" aria-label={text.tabsLabel} className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "handlers"}
            onClick={() => setTab("handlers")}
            className={
              tab === "handlers"
                ? "inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-surface-3 px-3 py-1.5 text-xs font-medium text-ink shadow-raise"
                : "inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
            }
          >
            <Workflow className="size-3.5" aria-hidden="true" />
            {text.handlersTab(outline.handlers.length + outline.subflows.length)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "variables"}
            onClick={() => setTab("variables")}
            className={
              tab === "variables"
                ? "inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-surface-3 px-3 py-1.5 text-xs font-medium text-ink shadow-raise"
                : "inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
            }
          >
            <Database className="size-3.5" aria-hidden="true" />
            {text.variablesTab(outline.variables.length)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "orphans"}
            onClick={() => setTab("orphans")}
            className={
              tab === "orphans"
                ? "inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-surface-3 px-3 py-1.5 text-xs font-medium text-ink shadow-raise"
                : "inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
            }
          >
            <AlertCircle className="size-3.5" aria-hidden="true" />
            {text.orphansTab(outline.orphans.length)}
          </button>
        </div>

        <div className="max-h-[55dvh] space-y-4 overflow-y-auto pr-1">
          {tab === "handlers" && (
            <>
              <section className="space-y-2">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {text.triggers(outline.handlers.length)}
                </h2>
                {outline.handlers.length === 0 ? (
                  <p className="rounded-lg border p-4 text-center text-sm text-muted-foreground">
                    {text.noTriggers}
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
                                {text.disabled}
                              </span>
                            )}
                            {handler.collapsed && (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {text.collapsed}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {text.topLevelSteps(handler.actionCount)}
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
                          {text.focus}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="space-y-2">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  <Layers className="size-3.5" aria-hidden="true" />
                  {text.subflows(outline.subflows.length)}
                </h2>
                {outline.subflows.length === 0 ? (
                  <p className="rounded-lg border p-4 text-center text-xs text-muted-foreground">
                    {text.noSubflows}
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
                            {text.subflowStats(subflow.actionCount, subflow.callerCount)}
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
                          {text.focus}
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
              <p role="status" className="text-xs text-spark-ink empty:hidden">
                {renamed}
              </p>
              {outline.variables.length === 0 ? (
                <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
                  {text.noVariables}
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {outline.variables.map((item) => (
                    <li
                      key={`${item.scope}:${item.name}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold">
                            {item.scope}:{item.name}
                          </code>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {text.variableStats(item.writes, item.reads)}
                        </p>
                        {usedBy(variableNodeId(item.scope, item.name))}
                        {renaming?.scope === item.scope && renaming.name === item.name && (
                          <RenameVariableForm
                            variable={renaming}
                            onRename={onRenameVariable}
                            onDone={(message) => {
                              setRenaming(null);
                              setRenamed(message);
                            }}
                            onCancel={() => setRenaming(null)}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`${renameCopy.action} ${item.scope}:${item.name}`}
                          onClick={() => {
                            setRenamed(null);
                            setRenaming({ scope: item.scope, name: item.name });
                          }}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          {renameCopy.action}
                        </Button>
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
                            {text.focus}
                          </Button>
                        )}
                      </div>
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
                  {text.noOrphans}
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {outline.orphans.map((orphan) => (
                    <li
                      key={`${orphan.kind}:${orphan.targetId}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-medium text-warning">
                          {text.orphanLabel[orphan.kind]}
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
                          {text.source}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            onCreateMissingTarget(orphan.kind, orphan.targetId);
                            onClose();
                          }}
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          {text.orphanCreate[orphan.kind]}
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
