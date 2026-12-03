import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useState } from "react";
import { Loader2, Save, UserPlus } from "lucide-react";
import { type AdminOverview, type AdminSettings, api } from "../api.ts";
import { TopBar } from "../components/AppChrome.tsx";
import {
  Button,
  Input,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Switch,
} from "../components/ui.tsx";
import { formatCount } from "../lib/plan.ts";
import { useI18n } from "../lib/useI18n.ts";

type NumberSetting = Exclude<keyof AdminSettings, "free_signups_open">;

function NumberField({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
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
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={Number.isFinite(value) ? value : ""}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="max-w-[180px] tabular-nums"
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Admins read and change the cost guards, and let accounts in from the waiting list. */
export function AdminPage() {
  const { locale, copy } = useI18n();
  const text = copy.admin;
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [draft, setDraft] = useState<AdminSettings | null>(null);
  const [busy, setBusy] = useState<"save" | "admit" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [admitCount, setAdmitCount] = useState(10);

  const show = useCallback((loaded: AdminOverview) => {
    setOverview(loaded);
    setDraft(loaded.settings);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .adminOverview()
      .then((loaded) => active && show(loaded))
      .catch((failure: unknown) => {
        if (active) {
          setError(failure instanceof Error ? failure.message : "Could not load the admin page");
        }
      });
    return () => {
      active = false;
    };
  }, [show]);

  const run = async (kind: "save" | "admit", action: () => Promise<string>) => {
    setBusy(kind);
    setMessage(null);
    setError(null);
    try {
      const done = await action();
      show(await api.adminOverview());
      setMessage(done);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save");
    } finally {
      setBusy(null);
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (draft) {
      void run("save", async () => {
        await api.updateAdminSettings(draft);
        return text.saved;
      });
    }
  };

  const admit = (event: FormEvent) => {
    event.preventDefault();
    void run("admit", async () => {
      const { admitted } = await api.admitWaiting(admitCount);
      return text.admitted(formatCount(admitted, locale));
    });
  };

  const count = (value: number) => formatCount(value, locale);
  const setNumber = (key: NumberSetting) => (value: number) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  const dateFormat = new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="grid max-w-[880px] gap-6">
      <TopBar crumbs={[{ label: text.title }]} />
      <PageHeader title={text.title} description={text.description} />
      {message && <Notice tone="positive">{message}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
      {!overview || !draft ? (
        !error && (
          <div className="flex justify-center py-12">
            <Loader2 className="size-8 animate-spin text-spark-ink" />
          </div>
        )
      ) : (
        <>
          <Panel>
            <PanelHeader title={text.capacityTitle} />
            <PanelBody className="space-y-4">
              <p className="text-sm font-medium tabular-nums">
                {text.activeFreeBots(
                  count(overview.active_free_bots),
                  count(overview.settings.max_active_free_bots),
                )}
              </p>
              <table className="w-full text-left text-[13px] leading-[18px]">
                <caption className="sr-only">{text.plansTitle}</caption>
                <thead className="text-xs text-ink-muted">
                  <tr>
                    <th scope="col" className="py-1.5 font-medium">
                      {text.planColumn}
                    </th>
                    <th scope="col" className="py-1.5 text-right font-medium">
                      {text.botsColumn}
                    </th>
                    <th scope="col" className="py-1.5 text-right font-medium">
                      {text.enabledColumn}
                    </th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {overview.plans.map((row) => (
                    <tr key={row.plan} className="border-t border-line">
                      <th scope="row" className="py-1.5 font-medium">
                        {copy.plans.names[row.plan]}
                      </th>
                      <td className="py-1.5 text-right">{count(row.bots)}</td>
                      <td className="py-1.5 text-right">{count(row.enabled)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader title={text.settingsTitle} description={text.settingsDescription} />
            <PanelBody>
              <form onSubmit={save} className="grid gap-5">
                <div className="grid gap-1.5">
                  <Switch
                    checked={draft.free_signups_open}
                    onChange={(open) =>
                      setDraft((current) =>
                        current ? { ...current, free_signups_open: open } : current,
                      )
                    }
                    label={text.signupsOpen}
                  >
                    {text.signupsOpen}
                  </Switch>
                  <p className="text-xs text-ink-muted">{text.signupsOpenHint}</p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <NumberField
                    label={text.maxFreeBots}
                    hint={text.maxFreeBotsHint}
                    value={draft.max_active_free_bots}
                    min={0}
                    onChange={setNumber("max_active_free_bots")}
                  />
                  <NumberField
                    label={text.suspendAfter}
                    hint={text.suspendAfterHint}
                    value={draft.suspend_after_minutes}
                    min={1}
                    onChange={setNumber("suspend_after_minutes")}
                  />
                  <NumberField
                    label={text.freePerMinute}
                    hint={text.perMinuteHint}
                    value={draft.free_executions_per_minute}
                    min={1}
                    onChange={setNumber("free_executions_per_minute")}
                  />
                  <NumberField
                    label={text.paidPerMinute}
                    hint={text.perMinuteHint}
                    value={draft.paid_executions_per_minute}
                    min={1}
                    onChange={setNumber("paid_executions_per_minute")}
                  />
                </div>
                <div>
                  <Button type="submit" disabled={busy !== null}>
                    {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}
                    {text.save}
                  </Button>
                </div>
              </form>
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader
              title={text.waitlistTitle}
              description={
                overview.waiting_accounts > 0 && overview.oldest_waiting_since
                  ? text.waiting(
                      count(overview.waiting_accounts),
                      dateFormat.format(new Date(overview.oldest_waiting_since)),
                    )
                  : text.noneWaiting
              }
            />
            {overview.waiting_accounts > 0 && (
              <PanelBody>
                <form onSubmit={admit} className="flex flex-wrap items-end gap-3">
                  <NumberField
                    label={text.admitCount}
                    value={admitCount}
                    min={1}
                    max={100}
                    onChange={setAdmitCount}
                  />
                  <Button type="submit" variant="outline" disabled={busy !== null}>
                    {busy === "admit" ? <Loader2 className="animate-spin" /> : <UserPlus />}
                    {text.admit}
                  </Button>
                </form>
              </PanelBody>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
