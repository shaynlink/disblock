import { Loader2, MapPin, Plus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.ts";
import { Tag } from "../../components/Tag.tsx";
import { Button, Input, Notice, Segmented } from "../../components/ui.tsx";
import type { AppCopy } from "../../lib/i18nCopy.ts";
import { useI18n } from "../../lib/useI18n.ts";
import type { BotGuildResources, CommandTarget } from "../../types.ts";
import {
  MAX_TARGET_GUILDS,
  commandsWithoutServers,
  distinctServers,
  draftsFrom,
  isServerId,
  targetKey,
  targetsChanged,
  targetsPayload,
  type TargetDraft,
  type TargetDrafts,
  type TargetMode,
} from "./commandTargets.ts";

function commandLabel(target: CommandTarget): string {
  return target.kind === "chat_input" ? `/${target.name}` : target.name;
}

function TargetRow({
  target,
  draft,
  guilds,
  copy,
  disabled,
  onChange,
}: {
  target: CommandTarget;
  draft: TargetDraft;
  guilds: BotGuildResources[];
  copy: AppCopy["environments"];
  disabled: boolean;
  onChange: (draft: TargetDraft) => void;
}) {
  const label = commandLabel(target);
  const [serverId, setServerId] = useState("");
  const [invalid, setInvalid] = useState(false);
  const serverName = (id: string) =>
    guilds.find((guild) => guild.id === id)?.name ?? copy.serverScope(id);
  const toggle = (id: string, selected: boolean) =>
    onChange({
      ...draft,
      guildIds: selected
        ? [...draft.guildIds, id]
        : draft.guildIds.filter((guildId) => guildId !== id),
    });
  const addServer = () => {
    const id = serverId.trim();
    if (!isServerId(id)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setServerId("");
    if (!draft.guildIds.includes(id)) toggle(id, true);
  };
  const manual = draft.guildIds.filter((id) => !guilds.some((guild) => guild.id === id));

  return (
    <li className="space-y-3 px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-medium">{label}</span>
          <Tag>{copy.commandKind(target.kind)}</Tag>
        </div>
        {target.targetable ? (
          <Segmented<TargetMode>
            label={copy.targetModeLabel(label)}
            value={draft.mode}
            options={[
              { value: "global", label: copy.targetGlobal },
              { value: "servers", label: copy.targetServers },
            ]}
            onChange={(mode) => !disabled && onChange({ ...draft, mode })}
          />
        ) : (
          <Tag>{copy.targetGlobal}</Tag>
        )}
      </div>
      {!target.targetable && <p className="text-xs text-ink-muted">{copy.notTargetable}</p>}
      {target.targetable && draft.mode === "servers" && (
        <div className="space-y-2">
          {guilds.length > 0 && (
            <ul className="grid gap-1 sm:grid-cols-2">
              {guilds.map((guild) => (
                <li key={guild.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 hover:bg-surface-2">
                    <input
                      type="checkbox"
                      checked={draft.guildIds.includes(guild.id)}
                      disabled={disabled}
                      onChange={(event) => toggle(guild.id, event.target.checked)}
                    />
                    <span className="truncate">{guild.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {manual.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {manual.map((id) => (
                <Tag key={id}>
                  {serverName(id)}
                  <button
                    type="button"
                    aria-label={copy.removeServer(serverName(id))}
                    className="cursor-pointer text-ink-muted hover:text-ink"
                    disabled={disabled}
                    onClick={() => toggle(id, false)}
                  >
                    <X />
                  </button>
                </Tag>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <Input
              aria-label={copy.serverIdLabel(label)}
              aria-invalid={invalid || undefined}
              inputMode="numeric"
              placeholder={copy.serverIdPlaceholder}
              value={serverId}
              disabled={disabled}
              onChange={(event) => {
                setServerId(event.target.value);
                setInvalid(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addServer();
                }
              }}
              className="max-w-56"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={disabled || !serverId.trim()}
              onClick={addServer}
            >
              <Plus /> {copy.addServer}
            </Button>
          </div>
          {invalid && <p className="text-xs text-danger">{copy.invalidServerId}</p>}
        </div>
      )}
    </li>
  );
}

/**
 * Where each command of an environment's deployed version is registered:
 * globally, or only in chosen servers.
 */
export function CommandTargetsSection({
  botId,
  slug,
  deployedVersionId,
  onSaved,
}: {
  botId: string;
  slug: string;
  deployedVersionId: number | null;
  onSaved: () => void;
}) {
  const { copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  const [targets, setTargets] = useState<CommandTarget[]>([]);
  const [drafts, setDrafts] = useState<TargetDrafts>({});
  /** The servers the environment's bot is in; `null` until they are listed. */
  const [guilds, setGuilds] = useState<BotGuildResources[] | null>(null);
  const [guildsFailed, setGuildsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await api.environmentTargets(botId, slug);
      setTargets(next);
      setDrafts(draftsFrom(next));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.loadEnvironmentFailed);
    } finally {
      setLoading(false);
    }
  }, [botId, slug, copy.loadEnvironmentFailed]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, deployedVersionId]);

  const wantsServers = Object.values(drafts).some((draft) => draft.mode === "servers");
  useEffect(() => {
    if (!wantsServers || guilds !== null || guildsFailed) return;
    let cancelled = false;
    api
      .botResources(botId, slug)
      .then((resources) => {
        if (!cancelled) setGuilds(resources.guilds);
      })
      .catch(() => {
        if (!cancelled) setGuildsFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [botId, slug, wantsServers, guilds, guildsFailed]);

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const next = await api.setEnvironmentTargets(botId, slug, targetsPayload(targets, drafts));
      setTargets(next);
      setDrafts(draftsFrom(next));
      setSaved(true);
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.targetsFailed);
    } finally {
      setSaving(false);
    }
  };

  const servers = distinctServers(drafts);
  const missing = commandsWithoutServers(targets, drafts);
  const changed = targetsChanged(targets, drafts);
  const overLimit = servers > MAX_TARGET_GUILDS;

  return (
    <section className="space-y-2 border-t pt-4">
      <div className="flex items-center gap-2">
        <MapPin className="size-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold">{copy.targetsTitle}</h3>
      </div>
      <p className="text-xs text-muted-foreground">{copy.targetsIntro}</p>
      {error && <Notice tone="danger">{error}</Notice>}
      {saved && !changed && <Notice tone="positive">{copy.targetsSaved}</Notice>}
      {loading ? (
        <p className="text-sm text-muted-foreground">{copy.targetsLoading}</p>
      ) : targets.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.targetsEmpty}</p>
      ) : (
        <>
          {guildsFailed && wantsServers && (
            <Notice tone="warning">{copy.serversUnavailable}</Notice>
          )}
          <ul className="divide-y rounded-md border">
            {targets.map((target) => {
              const key = targetKey(target);
              return (
                <TargetRow
                  key={key}
                  target={target}
                  draft={drafts[key] ?? { mode: "global", guildIds: [] }}
                  guilds={guilds ?? []}
                  copy={copy}
                  disabled={saving}
                  onChange={(draft) => {
                    setSaved(false);
                    setDrafts((current) => ({ ...current, [key]: draft }));
                  }}
                />
              );
            })}
          </ul>
          {missing.length > 0 && (
            <p className="text-xs text-warning">
              {copy.noServerSelected(missing.map(commandLabel).join(", "))}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={overLimit ? "text-xs text-danger" : "text-xs text-muted-foreground"}>
              {copy.targetsLimit(servers, MAX_TARGET_GUILDS)}
            </p>
            <Button
              onClick={() => void save()}
              disabled={saving || !changed || missing.length > 0 || overLimit}
            >
              {saving ? <Loader2 className="animate-spin" /> : <MapPin />} {copy.saveTargets}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
