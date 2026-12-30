import { AlertTriangle, FileCode2, GitCompare, History, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { api } from "../api.ts";
import { diffPrograms } from "../blocks/programDiff.ts";
import { getPreviewMessages, messageKindLabel, previewText } from "../blocks/preview.ts";
import type { BotVersionDetail, BotVersionSummary, Program } from "../types.ts";
import type { Locale } from "../i18n/locales.ts";
import { formatLocale } from "../lib/plan.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Say } from "../lib/say.ts";
import { useSay } from "../lib/useSay.ts";
import { DiscordText } from "./DiscordText.tsx";
import { Button, Dialog } from "./ui.tsx";
import { Tag } from "./Tag.tsx";

function formatTimestamp(iso: string, locale: Locale): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : new Intl.DateTimeFormat(formatLocale(locale), {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

/** “1 trigger”, “4 déclencheurs”. */
function triggerCount(count: number, say: Say): string {
  return say(
    "{count, plural, one {# trigger} other {# triggers}}",
    "{count, plural, one {# déclencheur} other {# déclencheurs}}",
    { count },
  );
}

export function HistoryDialog({
  open,
  botId,
  dirty,
  currentProgram,
  onClose,
  onLoadDraft,
  onRestore,
}: {
  open: boolean;
  botId: string;
  dirty: boolean;
  currentProgram?: Program | null;
  onClose: () => void;
  onLoadDraft: (version: BotVersionDetail) => void;
  /** Rejects with the reason when the version could not be restored. */
  onRestore: (version: BotVersionDetail) => Promise<void>;
}) {
  const say = useSay();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={say("Version history", "Historique des versions")}
      description={say(
        "Inspect earlier saved revisions of your bot, compare against your current workspace, or restore a previous version.",
        "Parcourez les versions enregistrées de votre bot, comparez-les à l'éditeur actuel ou restaurez une version précédente.",
      )}
    >
      {open && (
        <HistoryBody
          botId={botId}
          dirty={dirty}
          currentProgram={currentProgram}
          onClose={onClose}
          onLoadDraft={onLoadDraft}
          onRestore={onRestore}
        />
      )}
    </Dialog>
  );
}

/**
 * What the server noted of a version, which it writes in English: "Initial production snapshot",
 * "Restored from v3", or "4 triggers, 1 subflow: /ping, /help".
 */
function versionSummary(version: BotVersionSummary, say: Say): string {
  const summary = version.summary;
  if (!summary) {
    return triggerCount(version.handler_count, say);
  }
  if (summary === "Initial production snapshot") {
    return say("Initial production snapshot", "Version de production initiale");
  }
  const restored = /^Restored from v(\d+)$/.exec(summary);
  if (restored) {
    return say("Restored from version {version}", "Restaurée depuis la version {version}", {
      version: restored[1]!,
    });
  }
  const counts = /^(\d+) triggers?(?:, (\d+) subflows?)?(.*)$/s.exec(summary);
  if (!counts) {
    return summary;
  }
  const subflows = counts[2]
    ? say(
        ", {count, plural, one {# subflow} other {# subflows}}",
        ", {count, plural, one {# sous-flux} other {# sous-flux}}",
        { count: Number(counts[2]) },
      )
    : "";
  return `${triggerCount(Number(counts[1]), say)}${subflows}${counts[3]}`;
}

function HistoryBody({
  botId,
  dirty,
  currentProgram,
  onClose,
  onLoadDraft,
  onRestore,
}: {
  botId: string;
  dirty: boolean;
  currentProgram?: Program | null;
  onClose: () => void;
  onLoadDraft: (version: BotVersionDetail) => void;
  /** Rejects with the reason when the version could not be restored. */
  onRestore: (version: BotVersionDetail) => Promise<void>;
}) {
  const { locale } = useI18n();
  const say = useSay();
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
        setListError(
          error instanceof Error
            ? error.message
            : say(
                "Could not load version history.",
                "Impossible de charger l'historique des versions.",
              ),
        );
        setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [botId, say]);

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
          message:
            error instanceof Error
              ? error.message
              : say(
                  "Could not load version details.",
                  "Impossible de charger le détail de la version.",
                ),
        });
      });
    return () => {
      active = false;
    };
  }, [botId, selectedId, say]);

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
      activeDetail && currentProgram
        ? diffPrograms(activeDetail.program, currentProgram, locale)
        : null,
    [activeDetail, currentProgram, locale],
  );

  const performLoadDraft = () => {
    if (!activeDetail) {
      return;
    }
    if (dirty && confirmMode !== "draft") {
      setConfirmMode("draft");
      return;
    }
    setActionError(null);
    try {
      onLoadDraft(activeDetail);
      onClose();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not open this version.");
    }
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
      await onRestore(activeDetail);
      onClose();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : say("Could not restore this version.", "Impossible de restaurer cette version."),
      );
    } finally {
      setActionBusy(false);
    }
  };

  if (loadingList) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {say("Loading version history…", "Chargement de l'historique…")}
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
        <p className="text-sm font-medium">
          {say("No saved versions yet", "Aucune version enregistrée pour l'instant")}
        </p>
        <p className="max-w-sm text-xs text-muted-foreground">
          {say(
            "Each time you save your bot, a snapshot is stored here so you can review or restore it later.",
            "À chaque enregistrement de votre bot, une copie est gardée ici pour la revoir ou la restaurer plus tard.",
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <ul
        aria-label={say("Saved versions", "Versions enregistrées")}
        className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1"
      >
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
                  <span className="text-sm font-semibold">
                    {say("Version", "Version")} {item.version}
                  </span>
                  {index === 0 ? (
                    <Tag tone="accent">{say("Latest", "Dernière")}</Tag>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">
                      {formatTimestamp(item.created_at, locale)}
                    </span>
                  )}
                </div>
                {index === 0 && (
                  <span className="text-[11px] text-muted-foreground">
                    {formatTimestamp(item.created_at, locale)}
                  </span>
                )}
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {versionSummary(item, say)}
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
                {say("Loading snapshot…", "Chargement de la version…")}
              </>
            ) : (
              <span className="text-destructive">
                {activeDetailError ?? say("Select a version", "Choisissez une version")}
              </span>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-base font-semibold">
                    {say("Version", "Version")} {activeDetail.version}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {say("Saved", "Enregistrée le")}{" "}
                    {formatTimestamp(activeDetail.created_at, locale)} ·{" "}
                    {triggerCount(activeDetail.handler_count, say)}
                    {activeDetail.subflow_count > 0
                      ? ` · ${activeDetail.subflow_count} ${say(activeDetail.subflow_count === 1 ? "subflow" : "subflows", "sous-flux")}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {!activeDetail.has_blocks && (
                    <Tag
                      tone="accent"
                      title={say(
                        "Its blocks are made from its program when you open it.",
                        "Ses blocs sont créés à partir de son programme quand vous l'ouvrez.",
                      )}
                    >
                      {say("Saved through the API", "Enregistrée par l'API")}
                    </Tag>
                  )}
                  {activeDetail.summary && <Tag>{versionSummary(activeDetail, say)}</Tag>}
                </div>
              </div>

              {diff && (
                <div className="space-y-1.5 rounded-md border bg-background px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <GitCompare aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    <span>
                      {say("Compared to current editor", "Par rapport à l'éditeur actuel")}
                    </span>
                  </div>
                  {!diff.hasChanges ? (
                    <p className="text-xs text-muted-foreground">
                      {say(
                        "Matches your current editor workspace ({unchangedCount} unchanged).",
                        "Identique aux blocs de l'éditeur ({unchangedCount} sans changement).",
                        { unchangedCount: diff.unchangedCount },
                      )}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {diff.addedHandlers.map((label, i) => (
                        <Tag key={`add-h-${i}`} tone="accent">
                          + {label}
                        </Tag>
                      ))}
                      {diff.addedSubflows.map((name) => (
                        <Tag key={`add-sf-${name}`} tone="accent">
                          + {say("subflow", "sous-flux")}: {name}
                        </Tag>
                      ))}
                      {diff.addedCanvases.map((name) => (
                        <Tag key={`add-img-${name}`} tone="accent">
                          + {say("image", "image")}: {name}
                        </Tag>
                      ))}
                      {diff.modifiedHandlers.map((label, i) => (
                        <Tag key={`mod-h-${i}`} tone="warning">
                          ~ {label}
                        </Tag>
                      ))}
                      {diff.modifiedSubflows.map((name) => (
                        <Tag key={`mod-sf-${name}`} tone="warning">
                          ~ {say("subflow", "sous-flux")}: {name}
                        </Tag>
                      ))}
                      {diff.modifiedCanvases.map((name) => (
                        <Tag key={`mod-img-${name}`} tone="warning">
                          ~ {say("image", "image")}: {name}
                        </Tag>
                      ))}
                      {diff.removedHandlers.map((label, i) => (
                        <Tag key={`rem-h-${i}`} tone="danger">
                          - {label}
                        </Tag>
                      ))}
                      {diff.removedSubflows.map((name) => (
                        <Tag key={`rem-sf-${name}`} tone="danger">
                          - {say("subflow", "sous-flux")}: {name}
                        </Tag>
                      ))}
                      {diff.removedCanvases.map((name) => (
                        <Tag key={`rem-img-${name}`} tone="danger">
                          - {say("image", "image")}: {name}
                        </Tag>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {say("Snapshot preview", "Aperçu de la version")}
                </p>
                {previewMessages.length === 0 ? (
                  <p className="rounded-md border bg-background px-3 py-4 text-xs text-muted-foreground">
                    {say(
                      "No message to show: {count, plural, one {# trigger} other {# triggers}} for roles, moderation or variables.",
                      "Aucun message à afficher : {count, plural, one {# déclencheur} other {# déclencheurs}} pour des rôles, de la modération ou des variables.",
                      { count: activeDetail.handler_count },
                    )}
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
                          <span>{messageKindLabel(msg.kind, locale)}</span>
                          {msg.ephemeral && (
                            <Tag>{say("Only user", "Visible par la personne seule")}</Tag>
                          )}
                        </div>
                        {msg.content && (
                          <div className="rounded bg-[#313338] px-2.5 py-1.5 text-xs text-[#dbdee1]">
                            <DiscordText text={previewText(msg.content)} />
                          </div>
                        )}
                        {!msg.content && msg.embeds?.[0]?.title && (
                          <div className="rounded bg-[#313338] px-2.5 py-1.5 text-xs font-medium text-[#dbdee1]">
                            {say("Embed:", "Embed :")}{" "}
                            <DiscordText text={previewText(msg.embeds[0].title)} />
                          </div>
                        )}
                        {!msg.content && msg.modal && (
                          <p className="truncate font-medium text-foreground">
                            {say("Modal:", "Formulaire :")} {msg.modal.title}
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
                className={`flex min-h-8 items-center gap-2 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs text-ink ${
                  confirmMode ? "visible" : "invisible"
                }`}
              >
                <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0 text-warning" />
                <span>
                  {confirmMode === "restore"
                    ? say(
                        "You have unsaved blocks. Click Restore & deploy again to discard them and switch to this version.",
                        "Vous avez des blocs non enregistrés. Cliquez encore sur Restaurer et déployer pour les abandonner et passer à cette version.",
                      )
                    : say(
                        "You have unsaved blocks. Click Load as draft again to replace them in the editor.",
                        "Vous avez des blocs non enregistrés. Cliquez encore sur Charger en brouillon pour les remplacer dans l'éditeur.",
                      )}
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
                  {confirmMode === "draft"
                    ? say("Confirm load draft", "Confirmer le chargement")
                    : say("Load as draft", "Charger en brouillon")}
                </Button>
                <Button
                  onClick={performRestore}
                  disabled={actionBusy}
                  aria-describedby={confirmMode === "restore" ? confirmMessageId : undefined}
                >
                  {actionBusy ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                  {confirmMode === "restore"
                    ? say("Confirm restore & deploy", "Confirmer la restauration")
                    : say("Restore & deploy", "Restaurer et déployer")}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
