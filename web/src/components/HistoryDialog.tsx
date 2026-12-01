import { AlertTriangle, FileCode2, GitCompare, History, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { api } from "../api.ts";
import { diffPrograms } from "../blocks/programDiff.ts";
import { getPreviewMessages, previewText } from "../blocks/preview.ts";
import type { BotVersionDetail, BotVersionSummary, Program, RestoredProgram } from "../types.ts";
import { DiscordText } from "./DiscordText.tsx";
import { Badge, Button, Dialog } from "./ui.tsx";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : dateFormatter.format(date);
}

export function HistoryDialog({
  open,
  botId,
  dirty,
  currentProgram,
  onClose,
  onLoadDraft,
  onRestored,
}: {
  open: boolean;
  botId: string;
  dirty: boolean;
  currentProgram?: Program | null;
  onClose: () => void;
  onLoadDraft: (workspace: object) => void;
  onRestored: (restored: RestoredProgram) => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title="Version history"
      description="Inspect earlier saved revisions of your bot, compare against your current workspace, or restore a previous version."
    >
      {open && (
        <HistoryBody
          botId={botId}
          dirty={dirty}
          currentProgram={currentProgram}
          onClose={onClose}
          onLoadDraft={onLoadDraft}
          onRestored={onRestored}
        />
      )}
    </Dialog>
  );
}

function HistoryBody({
  botId,
  dirty,
  currentProgram,
  onClose,
  onLoadDraft,
  onRestored,
}: {
  botId: string;
  dirty: boolean;
  currentProgram?: Program | null;
  onClose: () => void;
  onLoadDraft: (workspace: object) => void;
  onRestored: (restored: RestoredProgram) => void;
}) {
  const [versions, setVersions] = useState<BotVersionSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<BotVersionDetail | null>(null);
  const [detailError, setDetailError] = useState<{ id: number; message: string } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<"draft" | "restore" | null>(null);
  const confirmMessageId = useId();

  useEffect(() => {
    let active = true;
    api
      .botVersions(botId)
      .then((loaded) => {
        if (!active) {
          return;
        }
        setVersions(loaded);
        setSelectedId(loaded[0]?.id ?? null);
        setLoadingList(false);
      })
      .catch((error) => {
        if (!active) {
          return;
        }
        setListError(error instanceof Error ? error.message : "Could not load version history.");
        setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [botId]);

  useEffect(() => {
    if (selectedId === null) {
      return;
    }
    let active = true;
    api
      .botVersion(botId, selectedId)
      .then((loaded) => {
        if (!active) {
          return;
        }
        setDetail(loaded);
        setDetailError(null);
      })
      .catch((error) => {
        if (!active) {
          return;
        }
        setDetail(null);
        setDetailError({
          id: selectedId,
          message: error instanceof Error ? error.message : "Could not load version details.",
        });
      });
    return () => {
      active = false;
    };
  }, [botId, selectedId]);

  const activeDetail = detail && detail.id === selectedId ? detail : null;
  const activeDetailError =
    detailError && detailError.id === selectedId ? detailError.message : null;
  const loadingDetail = selectedId !== null && !activeDetail && !activeDetailError;

  const previewMessages = useMemo(
    () => (activeDetail ? getPreviewMessages(activeDetail.program) : []),
    [activeDetail],
  );
  const diff = useMemo(
    () =>
      activeDetail && currentProgram ? diffPrograms(activeDetail.program, currentProgram) : null,
    [activeDetail, currentProgram],
  );

  const performLoadDraft = () => {
    if (!activeDetail) {
      return;
    }
    if (dirty && confirmMode !== "draft") {
      setConfirmMode("draft");
      return;
    }
    onLoadDraft(activeDetail.workspace);
    onClose();
  };

  const performRestore = async () => {
    if (!activeDetail) {
      return;
    }
    if (dirty && confirmMode !== "restore") {
      setConfirmMode("restore");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const restored = await api.restoreBotVersion(botId, activeDetail.id);
      onRestored(restored);
      onClose();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not restore this version.");
    } finally {
      setActionBusy(false);
    }
  };

  if (loadingList) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading version history…
      </div>
    );
  }

  if (listError) {
    return <p className="py-8 text-center text-sm text-destructive">{listError}</p>;
  }

  if (versions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border bg-muted/20 px-6 py-12 text-center">
        <History aria-hidden="true" className="size-8 text-muted-foreground" />
        <p className="text-sm font-medium">No saved versions yet</p>
        <p className="max-w-sm text-xs text-muted-foreground">
          Each time you save your bot, a snapshot is stored here so you can review or restore it
          later.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <ul aria-label="Saved versions" className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
        {versions.map((item, index) => {
          const active = item.id === selectedId;
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelectedId(item.id);
                  setConfirmMode(null);
                  setActionError(null);
                }}
                className={`flex min-h-11 w-full cursor-pointer flex-col items-start gap-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
                  active
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-transparent hover:bg-muted/70"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold">Version {item.version}</span>
                  {index === 0 ? (
                    <Badge className="bg-primary text-primary-foreground">Latest</Badge>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">
                      {formatTimestamp(item.created_at)}
                    </span>
                  )}
                </div>
                {index === 0 && (
                  <span className="text-[11px] text-muted-foreground">
                    {formatTimestamp(item.created_at)}
                  </span>
                )}
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {item.summary || `${item.handler_count} triggers`}
                </p>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex min-w-0 flex-col justify-between gap-4 rounded-lg border bg-muted/20 p-4">
        {loadingDetail || !activeDetail ? (
          <div className="flex flex-1 items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            {loadingDetail ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Loading snapshot…
              </>
            ) : (
              <span className="text-destructive">{activeDetailError ?? "Select a version"}</span>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-base font-semibold">Version {activeDetail.version}</h2>
                  <p className="text-xs text-muted-foreground">
                    Saved {formatTimestamp(activeDetail.created_at)} · {activeDetail.handler_count}{" "}
                    {activeDetail.handler_count === 1 ? "trigger" : "triggers"}
                    {activeDetail.subflow_count > 0
                      ? ` · ${activeDetail.subflow_count} ${activeDetail.subflow_count === 1 ? "subflow" : "subflows"}`
                      : ""}
                  </p>
                </div>
                {activeDetail.summary && (
                  <Badge className="bg-secondary text-secondary-foreground">
                    {activeDetail.summary}
                  </Badge>
                )}
              </div>

              {diff && (
                <div className="space-y-1.5 rounded-md border bg-background px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <GitCompare aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    <span>Compared to current editor</span>
                  </div>
                  {!diff.hasChanges ? (
                    <p className="text-xs text-muted-foreground">
                      Matches your current editor workspace ({diff.unchangedCount} unchanged).
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {diff.addedHandlers.map((label, i) => (
                        <Badge key={`add-h-${i}`} className="bg-emerald-500/15 text-emerald-700">
                          + {label}
                        </Badge>
                      ))}
                      {diff.addedSubflows.map((name) => (
                        <Badge
                          key={`add-sf-${name}`}
                          className="bg-emerald-500/15 text-emerald-700"
                        >
                          + subflow: {name}
                        </Badge>
                      ))}
                      {diff.modifiedHandlers.map((label, i) => (
                        <Badge key={`mod-h-${i}`} className="bg-amber-500/15 text-amber-800">
                          ~ {label}
                        </Badge>
                      ))}
                      {diff.modifiedSubflows.map((name) => (
                        <Badge key={`mod-sf-${name}`} className="bg-amber-500/15 text-amber-800">
                          ~ subflow: {name}
                        </Badge>
                      ))}
                      {diff.removedHandlers.map((label, i) => (
                        <Badge key={`rem-h-${i}`} className="bg-destructive/15 text-destructive">
                          - {label}
                        </Badge>
                      ))}
                      {diff.removedSubflows.map((name) => (
                        <Badge
                          key={`rem-sf-${name}`}
                          className="bg-destructive/15 text-destructive"
                        >
                          - subflow: {name}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Snapshot preview
                </p>
                {previewMessages.length === 0 ? (
                  <p className="rounded-md border bg-background px-3 py-4 text-xs text-muted-foreground">
                    This version has {activeDetail.handler_count} non-message{" "}
                    {activeDetail.handler_count === 1 ? "trigger" : "triggers"} (roles, moderation,
                    or variables).
                  </p>
                ) : (
                  <ul className="max-h-[200px] space-y-2 overflow-y-auto pr-1">
                    {previewMessages.map((msg, idx) => (
                      <li
                        key={`${msg.handlerIndex}-${idx}`}
                        className="rounded-md border bg-background p-2.5 text-xs"
                      >
                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">{msg.trigger}</span>
                          <span>→</span>
                          <span>{msg.kind}</span>
                          {msg.ephemeral && (
                            <Badge className="bg-muted text-foreground">Only user</Badge>
                          )}
                        </div>
                        {msg.content && (
                          <div className="rounded bg-[#313338] px-2.5 py-1.5 text-xs text-[#dbdee1]">
                            <DiscordText text={previewText(msg.content)} />
                          </div>
                        )}
                        {!msg.content && msg.embeds?.[0]?.title && (
                          <div className="rounded bg-[#313338] px-2.5 py-1.5 text-xs font-medium text-[#dbdee1]">
                            Embed: <DiscordText text={previewText(msg.embeds[0].title)} />
                          </div>
                        )}
                        {!msg.content && msg.modal && (
                          <p className="truncate font-medium text-foreground">
                            Modal: {msg.modal.title}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="space-y-2 border-t pt-3">
              <div
                id={confirmMessageId}
                role="status"
                className={`flex min-h-8 items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-950 ${
                  confirmMode ? "visible" : "invisible"
                }`}
              >
                <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0 text-amber-600" />
                <span>
                  {confirmMode === "restore"
                    ? "You have unsaved blocks. Click Restore & deploy again to discard them and switch to this version."
                    : "You have unsaved blocks. Click Load as draft again to replace them in the editor."}
                </span>
              </div>
              {actionError && <p className="text-xs text-destructive">{actionError}</p>}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={performLoadDraft}
                  disabled={actionBusy}
                  aria-describedby={confirmMode === "draft" ? confirmMessageId : undefined}
                >
                  <FileCode2 />
                  {confirmMode === "draft" ? "Confirm load draft" : "Load as draft"}
                </Button>
                <Button
                  onClick={performRestore}
                  disabled={actionBusy}
                  aria-describedby={confirmMode === "restore" ? confirmMessageId : undefined}
                >
                  {actionBusy ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                  {confirmMode === "restore" ? "Confirm restore & deploy" : "Restore & deploy"}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
