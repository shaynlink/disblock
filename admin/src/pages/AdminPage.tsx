import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useState } from "react";
import {
  Activity,
  ExternalLink,
  Loader2,
  OctagonPause,
  Play,
  RefreshCw,
  Save,
  UserPlus,
} from "lucide-react";
import { adminApi, formatCount } from "../api.ts";
import { formatDateTime, formatEuros, providerStatusTone } from "../format.ts";
import { useI18n, useSay } from "../i18n.ts";
import type {
  AdminBot,
  AdminIdentity,
  AdminOverview,
  AdminSection,
  AdminSettings,
} from "../types.ts";
import {
  Button,
  Dialog,
  Input,
  MetricCard,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Switch,
  Tag,
} from "../ui.tsx";

type NumberSetting = Exclude<keyof AdminSettings, "free_signups_open">;

function BotTable({
  bots,
  caption,
  onOpenUser,
  action,
}: {
  bots: AdminBot[];
  caption: string;
  onOpenUser?: (userId: string) => void;
  action: (bot: AdminBot) => ReactNode;
}) {
  const { locale, copy } = useI18n();
  const text = copy.admin;
  return (
    <div tabIndex={0} role="region" aria-label={caption} className="overflow-x-auto">
      <table className="w-full text-left text-[13px] leading-[18px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-xs text-ink-muted">
          <tr>
            <th scope="col" className="py-1.5 font-medium">
              {text.botColumn}
            </th>
            <th scope="col" className="py-1.5 font-medium">
              {text.ownerColumn}
            </th>
            <th scope="col" className="py-1.5 text-right font-medium">
              {text.runsColumn}
            </th>
            <th scope="col" className="py-1.5 pl-4 font-medium">
              {text.stateColumn}
            </th>
            <th scope="col" className="py-1.5 text-right font-medium">
              <span className="sr-only">{text.actionsColumn}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {bots.map((bot) => (
            <tr key={bot.id} className="border-t border-line align-middle">
              <th scope="row" className="py-2 font-medium">
                <span className="block truncate">{bot.name}</span>
                <span className="text-xs font-normal text-ink-muted">{copy.plans[bot.plan]}</span>
              </th>
              <td className="py-2 text-ink-muted">
                {onOpenUser ? (
                  <button
                    type="button"
                    onClick={() => onOpenUser(bot.owner_id)}
                    title={text.inspectOwner}
                    className="cursor-pointer font-medium text-ink hover:text-spark-ink hover:underline"
                  >
                    {bot.owner}
                  </button>
                ) : (
                  bot.owner
                )}
              </td>
              <td className="py-2 text-right tabular-nums">
                {formatCount(bot.runs_last_hour, locale)}
              </td>
              <td className="py-2 pl-4">
                {bot.suspension ? (
                  <Tag tone="danger">{text.reasons[bot.suspension.reason]}</Tag>
                ) : (
                  <Tag tone="neutral">{text.running}</Tag>
                )}
              </td>
              <td className="py-2 text-right">{action(bot)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NumberField({
  name,
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  name: string;
  label: string;
  hint?: ReactNode;
  value: number;
  min: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] leading-[18px] font-medium">
        {label}
      </label>
      <Input
        id={id}
        name={name}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          const parsed = Number.parseInt(event.target.value, 10);
          onChange(Number.isFinite(parsed) ? parsed : min);
        }}
        className="max-w-44 tabular-nums"
      />
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}

export function AdminPage({
  onIdentity,
  onNavigate,
  onOpenUser,
}: {
  onIdentity?: (identity: AdminIdentity) => void;
  onNavigate?: (section: AdminSection) => void;
  onOpenUser?: (userId: string) => void;
}) {
  const { locale, copy } = useI18n();
  const say = useSay();
  const text = copy.admin;
  const admitId = useId();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [admitCount, setAdmitCount] = useState(10);
  const [suspendTarget, setSuspendTarget] = useState<AdminBot | null>(null);
  const [suspendNote, setSuspendNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "positive" | "danger"; message: string } | null>(
    null,
  );

  const reload = useCallback(async () => {
    setBusy("load");
    try {
      const overview = await adminApi.overview();
      setData(overview);
      setSettings(overview.settings);
      onIdentity?.(overview.admin);
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not load admin overview", "Impossible de charger la vue d'ensemble"),
      });
    } finally {
      setBusy(null);
    }
  }, [onIdentity, say]);

  useEffect(() => {
    let active = true;
    adminApi.overview().then(
      (overview) => {
        if (!active) return;
        setData(overview);
        setSettings(overview.settings);
        onIdentity?.(overview.admin);
      },
      (failure: unknown) => {
        if (!active) return;
        setNotice({
          tone: "danger",
          message:
            failure instanceof Error
              ? failure.message
              : say("Could not load admin overview", "Impossible de charger la vue d'ensemble"),
        });
      },
    );
    return () => {
      active = false;
    };
  }, [onIdentity, say]);

  const setNumber = (key: NumberSetting, value: number) => {
    setSettings((current) => (current ? { ...current, [key]: value } : current));
  };

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!settings) {
      return;
    }
    setBusy("settings");
    setNotice(null);
    try {
      const saved = await adminApi.updateSettings(settings);
      setSettings(saved);
      setNotice({ tone: "positive", message: text.saved });
      await reload();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not save settings", "Impossible d'enregistrer les réglages"),
      });
    } finally {
      setBusy(null);
    }
  };

  const admit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy("admit");
    setNotice(null);
    try {
      const { admitted } = await adminApi.admitWaiting(admitCount);
      setNotice({ tone: "positive", message: text.admitted(formatCount(admitted, locale)) });
      await reload();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not admit accounts", "Impossible d'admettre des comptes"),
      });
    } finally {
      setBusy(null);
    }
  };

  const suspend = async (event: FormEvent) => {
    event.preventDefault();
    if (!suspendTarget) {
      return;
    }
    setBusy(suspendTarget.id);
    setNotice(null);
    try {
      await adminApi.suspendBot(suspendTarget.id, suspendNote.trim());
      setNotice({ tone: "positive", message: text.suspended(suspendTarget.name) });
      setSuspendTarget(null);
      setSuspendNote("");
      await reload();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not suspend bot", "Impossible de suspendre le bot"),
      });
    } finally {
      setBusy(null);
    }
  };

  const resume = async (bot: AdminBot) => {
    setBusy(bot.id);
    setNotice(null);
    try {
      await adminApi.resumeBot(bot.id);
      setNotice({ tone: "positive", message: text.resumed(bot.name) });
      await reload();
    } catch (failure) {
      setNotice({
        tone: "danger",
        message:
          failure instanceof Error
            ? failure.message
            : say("Could not resume bot", "Impossible de relancer le bot"),
      });
    } finally {
      setBusy(null);
    }
  };

  const usedShare = data
    ? Math.min(1, data.active_free_bots / Math.max(1, data.settings.max_active_free_bots))
    : 0;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void reload()}
            disabled={busy === "load"}
          >
            {busy === "load" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {copy.shell.refresh}
          </Button>
        }
      />

      {notice && <Notice tone={notice.tone}>{notice.message}</Notice>}

      {!data || !settings ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-8 animate-spin text-spark-ink" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label={text.kpiUsers}
              value={formatCount(data.total_users, locale)}
              hint={
                data.banned_users > 0
                  ? text.kpiBannedSuffix(formatCount(data.banned_users, locale))
                  : undefined
              }
            />
            <MetricCard
              label={text.kpiRuns1h}
              value={formatCount(data.runs_last_hour, locale)}
              hint={text.kpiErrorsSuffix(formatCount(data.errors_last_hour, locale))}
            />
            <MetricCard label={text.kpiMrr} value={formatEuros(data.estimated_mrr_cents, locale)} />
            <MetricCard
              label={text.kpiWaitlist}
              value={formatCount(data.waiting_accounts, locale)}
              hint={
                data.oldest_waiting_since
                  ? formatDateTime(data.oldest_waiting_since, locale)
                  : undefined
              }
            />
          </div>

          {data.provider_badges.length > 0 && (
            <Panel>
              <PanelHeader
                title={
                  <span className="flex items-center gap-2">
                    <Activity className="size-4 text-spark-ink" aria-hidden="true" />
                    {text.providersStripTitle}
                  </span>
                }
                action={
                  onNavigate && (
                    <Button variant="outline" size="sm" onClick={() => onNavigate("monitoring")}>
                      <ExternalLink />
                      {text.providersStripAction}
                    </Button>
                  )
                }
              />
              <PanelBody>
                <div className="flex flex-wrap gap-2">
                  {data.provider_badges.map((badge) => (
                    <Tag key={badge.provider} tone={providerStatusTone(badge.status)}>
                      <span className="capitalize">{badge.provider}</span>
                      <span>· {copy.providerStatus[badge.status]}</span>
                      {badge.latency_ms != null && <span>({badge.latency_ms}ms)</span>}
                    </Tag>
                  ))}
                </div>
              </PanelBody>
            </Panel>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title={text.capacityTitle} />
              <PanelBody className="space-y-4">
                <div>
                  <p className="text-sm font-medium tabular-nums">
                    {text.activeFreeBots(
                      formatCount(data.active_free_bots, locale),
                      formatCount(data.settings.max_active_free_bots, locale),
                    )}
                  </p>
                  <div
                    className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={data.settings.max_active_free_bots}
                    aria-valuenow={data.active_free_bots}
                  >
                    <div
                      className={`h-full rounded-full ${usedShare >= 1 ? "bg-danger" : "bg-spark"}`}
                      style={{ width: `${usedShare * 100}%` }}
                    />
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-medium text-ink-muted">{text.plansTitle}</h3>
                  <table className="w-full text-left text-[13px] leading-[18px]">
                    <thead className="text-xs text-ink-muted">
                      <tr>
                        <th scope="col" className="py-1 font-medium">
                          {text.planColumn}
                        </th>
                        <th scope="col" className="py-1 text-right font-medium">
                          {text.botsColumn}
                        </th>
                        <th scope="col" className="py-1 text-right font-medium">
                          {text.enabledColumn}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.plans.map((row) => (
                        <tr key={row.plan} className="border-t border-line">
                          <th scope="row" className="py-1.5 font-medium">
                            {copy.plans[row.plan]}
                          </th>
                          <td className="py-1.5 text-right tabular-nums">
                            {formatCount(row.bots, locale)}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">
                            {formatCount(row.enabled, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="border-t border-line pt-4">
                  <h3 className="text-sm font-medium">{text.waitlistTitle}</h3>
                  {data.waiting_accounts === 0 ? (
                    <p className="mt-1 text-xs text-ink-muted">{text.noneWaiting}</p>
                  ) : (
                    <>
                      <p className="mt-1 text-xs text-ink-muted">
                        {text.waiting(
                          formatCount(data.waiting_accounts, locale),
                          data.oldest_waiting_since
                            ? formatDateTime(data.oldest_waiting_since, locale)
                            : "",
                        )}
                      </p>
                      <form onSubmit={(e) => void admit(e)} className="mt-3 flex items-end gap-2">
                        <div className="grid gap-1">
                          <label htmlFor={admitId} className="text-xs font-medium text-ink-muted">
                            {text.admitCount}
                          </label>
                          <Input
                            id={admitId}
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={1_000}
                            value={admitCount}
                            onChange={(event) => {
                              const parsed = Number.parseInt(event.target.value, 10);
                              setAdmitCount(Number.isFinite(parsed) ? parsed : 1);
                            }}
                            className="w-28 tabular-nums"
                          />
                        </div>
                        <Button type="submit" disabled={busy !== null}>
                          {busy === "admit" ? <Loader2 className="animate-spin" /> : <UserPlus />}
                          {text.admit}
                        </Button>
                      </form>
                    </>
                  )}
                </div>
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader title={text.settingsTitle} description={text.settingsDescription} />
              <PanelBody>
                <form onSubmit={(e) => void saveSettings(e)} className="grid gap-4">
                  <div>
                    <Switch
                      checked={settings.free_signups_open}
                      onChange={(checked) =>
                        setSettings((current) =>
                          current ? { ...current, free_signups_open: checked } : current,
                        )
                      }
                      label={text.signupsOpen}
                    >
                      {text.signupsOpen}
                    </Switch>
                    <p className="mt-1 pl-11 text-xs text-ink-muted">{text.signupsOpenHint}</p>
                  </div>
                  <NumberField
                    name="max_active_free_bots"
                    label={text.maxFreeBots}
                    hint={text.maxFreeBotsHint}
                    value={settings.max_active_free_bots}
                    min={0}
                    max={100_000}
                    onChange={(value) => setNumber("max_active_free_bots", value)}
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <NumberField
                      name="free_executions_per_minute"
                      label={text.freePerMinute}
                      value={settings.free_executions_per_minute}
                      min={1}
                      max={60_000}
                      onChange={(value) => setNumber("free_executions_per_minute", value)}
                    />
                    <NumberField
                      name="paid_executions_per_minute"
                      label={text.paidPerMinute}
                      value={settings.paid_executions_per_minute}
                      min={1}
                      max={60_000}
                      onChange={(value) => setNumber("paid_executions_per_minute", value)}
                    />
                  </div>
                  <p className="-mt-2 text-xs text-ink-muted">{text.perMinuteHint}</p>
                  <NumberField
                    name="suspend_after_minutes"
                    label={text.suspendAfter}
                    hint={text.suspendAfterHint}
                    value={settings.suspend_after_minutes}
                    min={1}
                    max={120}
                    onChange={(value) => setNumber("suspend_after_minutes", value)}
                  />
                  <div>
                    <Button type="submit" disabled={busy !== null}>
                      {busy === "settings" ? <Loader2 className="animate-spin" /> : <Save />}
                      {text.save}
                    </Button>
                  </div>
                </form>
              </PanelBody>
            </Panel>
          </div>

          <Panel>
            <PanelHeader title={text.suspendedTitle} />
            <PanelBody>
              {data.suspended.length === 0 ? (
                <p className="text-xs text-ink-muted">{text.noSuspended}</p>
              ) : (
                <BotTable
                  bots={data.suspended}
                  caption={text.suspendedTitle}
                  onOpenUser={onOpenUser}
                  action={(bot) => (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void resume(bot)}
                    >
                      {busy === bot.id ? <Loader2 className="animate-spin" /> : <Play />}
                      {text.resume}
                    </Button>
                  )}
                />
              )}
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader title={text.busiestTitle} description={text.busiestDescription} />
            <PanelBody>
              {data.busiest.length === 0 ? (
                <p className="text-xs text-ink-muted">{text.noBusiest}</p>
              ) : (
                <BotTable
                  bots={data.busiest}
                  caption={text.busiestTitle}
                  onOpenUser={onOpenUser}
                  action={(bot) =>
                    bot.suspension ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => void resume(bot)}
                      >
                        <Play />
                        {text.resume}
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => {
                          setSuspendTarget(bot);
                          setSuspendNote("");
                        }}
                      >
                        <OctagonPause />
                        {text.suspend}
                      </Button>
                    )
                  }
                />
              )}
            </PanelBody>
          </Panel>
        </>
      )}

      <Dialog
        open={Boolean(suspendTarget)}
        onClose={() => !busy && setSuspendTarget(null)}
        title={suspendTarget ? `${text.suspend} · ${suspendTarget.name}` : text.suspend}
        description={text.noteHint}
        closeLabel={copy.common.close}
      >
        <form onSubmit={(e) => void suspend(e)} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="suspend-note-input" className="text-xs font-medium">
              {text.noteLabel}
            </label>
            <Input
              id="suspend-note-input"
              value={suspendNote}
              onChange={(e) => setSuspendNote(e.target.value)}
              maxLength={240}
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSuspendTarget(null)}
              disabled={busy !== null}
            >
              {copy.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={busy !== null}>
              {busy ? <Loader2 className="animate-spin" /> : <OctagonPause />}
              {text.suspend}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
