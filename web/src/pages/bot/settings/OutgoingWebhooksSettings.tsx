import { type FormEvent, useCallback, useEffect, useId, useState } from "react";
import { KeyRound, Loader2, Pencil, Plus, RefreshCw, RotateCw, Send, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { ApiError, api } from "../../../api.ts";
import { Choice } from "../../../components/Choice.tsx";
import { Tag, type TagTone } from "../../../components/Tag.tsx";
import {
  Button,
  CopyButton,
  Dialog,
  Input,
  Notice,
  Panel,
  PanelBody,
  PanelHeader,
  Switch,
} from "../../../components/ui.tsx";
import { LOCALE_META } from "../../../i18n/locales.ts";
import { CHOICE_CLASS } from "../../../lib/styles.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import {
  type NewOutgoingWebhook,
  type OutgoingWebhook,
  type WebhookDelivery,
  type WebhookDeliveryStatus,
  WEBHOOK_EVENTS,
} from "../../../types.ts";
import { useBot } from "../context.ts";

/** How often a delivery about to leave is looked at again. */
const POLL_MS = 2_000;
/** A next attempt further than this is waiting, not leaving. */
const LEAVING_MS = 15_000;

const STATUS_TONE: Record<WebhookDeliveryStatus, TagTone> = {
  pending: "info",
  delivered: "accent",
  failed: "danger",
};

/** What a dialog is open for. */
type Open =
  | { kind: "new" }
  | { kind: "edit" | "renew" | "delete"; webhook: OutgoingWebhook }
  | { kind: "secret"; secret: string };

function useDateTime(): (value: string) => string {
  const { locale } = useI18n();
  const format = new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (value) => format.format(new Date(value));
}

/** The addresses told what happens to the bot. */
export function OutgoingWebhooksSettings() {
  const { copy } = useI18n();
  const text = copy.outgoingWebhooks;
  const { bot, billing } = useBot();
  const [webhooks, setWebhooks] = useState<OutgoingWebhook[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = billing?.limits.outgoing_webhooks ?? null;
  const full = webhooks !== null && allowed !== null && webhooks.length >= allowed;

  useEffect(() => {
    let active = true;
    api.outgoingWebhooks(bot.id).then(
      (loaded) => active && setWebhooks(loaded),
      (failure: unknown) =>
        active && setError(failure instanceof ApiError ? failure.message : text.failed),
    );
    return () => {
      active = false;
    };
  }, [bot.id, text.failed]);

  const replace = (next: OutgoingWebhook) =>
    setWebhooks((current) => current?.map((item) => (item.id === next.id ? next : item)) ?? null);

  /** Run a change behind a dialog, which stays open when it fails. */
  const change = async (action: () => Promise<Open | null>) => {
    setBusy(true);
    setError(null);
    try {
      setOpen(await action());
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : text.failed);
    } finally {
      setBusy(false);
    }
  };

  const save = (webhook: OutgoingWebhook | null, asked: NewOutgoingWebhook) =>
    change(async () => {
      if (webhook) {
        replace(await api.updateOutgoingWebhook(bot.id, webhook.id, asked));
        return null;
      }
      const { secret, ...created } = await api.createOutgoingWebhook(bot.id, asked);
      setWebhooks((current) => [...(current ?? []), created]);
      return { kind: "secret", secret };
    });

  const close = () => {
    if (!busy) {
      setOpen(null);
      setError(null);
    }
  };

  return (
    <div className="grid gap-6">
      <Panel>
        <PanelHeader
          title={text.title}
          description={text.description}
          action={
            <Button
              variant="outline"
              disabled={!webhooks || full}
              onClick={() => setOpen({ kind: "new" })}
            >
              <Plus />
              {text.add}
            </Button>
          }
        />
        <PanelBody className="grid gap-4">
          {error && !open && <Notice tone="danger">{error}</Notice>}
          {!webhooks
            ? !error && <Loader2 className="mx-auto size-6 animate-spin text-spark-ink" />
            : webhooks.length === 0 && <p className="text-sm text-ink-muted">{text.empty}</p>}
          {webhooks && allowed !== null && (
            <p className="text-xs text-ink-muted">
              {text.used(String(webhooks.length), String(allowed))}
              {full && billing?.plan !== "max" && (
                <>
                  {" · "}
                  <Link
                    to={`/bots/${bot.id}/billing`}
                    className="font-medium text-spark-ink hover:underline"
                  >
                    {text.seePlans}
                  </Link>
                </>
              )}
            </p>
          )}
        </PanelBody>
        {webhooks && webhooks.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {webhooks.map((webhook) => (
              <WebhookRow key={webhook.id} webhook={webhook} onChanged={replace} onOpen={setOpen} />
            ))}
          </ul>
        )}
      </Panel>

      {(open?.kind === "new" || open?.kind === "edit") && (
        <WebhookDialog
          webhook={open.kind === "edit" ? open.webhook : null}
          busy={busy}
          error={error}
          onSave={(asked) => void save(open.kind === "edit" ? open.webhook : null, asked)}
          onClose={close}
        />
      )}
      {open?.kind === "secret" && (
        <Dialog open onClose={close} title={text.secretTitle}>
          <Notice tone="warning">{text.secretNotice}</Notice>
          <div className="flex items-center gap-2">
            <Input
              readOnly
              aria-label={text.secret}
              value={open.secret}
              onFocus={(event) => event.target.select()}
              className="flex-1 font-mono text-xs"
            />
            <CopyButton value={open.secret} />
          </div>
          <div className="flex justify-end">
            <Button onClick={close}>{text.done}</Button>
          </div>
        </Dialog>
      )}
      {open?.kind === "renew" && (
        <ConfirmDialog
          title={text.renewTitle}
          description={text.renewDescription}
          action={text.renew}
          busy={busy}
          error={error}
          onConfirm={() =>
            void change(async () => {
              const { secret, ...renewed } = await api.renewOutgoingWebhookSecret(
                bot.id,
                open.webhook.id,
              );
              replace(renewed);
              return { kind: "secret", secret };
            })
          }
          onClose={close}
        />
      )}
      {open?.kind === "delete" && (
        <ConfirmDialog
          title={text.deleteTitle}
          description={text.deleteDescription(open.webhook.url)}
          action={text.delete}
          destructive
          busy={busy}
          error={error}
          onConfirm={() =>
            void change(async () => {
              await api.deleteOutgoingWebhook(bot.id, open.webhook.id);
              setWebhooks(
                (current) => current?.filter((item) => item.id !== open.webhook.id) ?? null,
              );
              return null;
            })
          }
          onClose={close}
        />
      )}
    </div>
  );
}

function WebhookRow({
  webhook,
  onChanged,
  onOpen,
}: {
  webhook: OutgoingWebhook;
  onChanged: (webhook: OutgoingWebhook) => void;
  onOpen: (open: Open) => void;
}) {
  const { copy } = useI18n();
  const text = copy.outgoingWebhooks;
  const { bot } = useBot();
  const dateTime = useDateTime();
  const [expanded, setExpanded] = useState(false);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = useCallback(
    (failure: unknown) => setError(failure instanceof ApiError ? failure.message : text.failed),
    [text.failed],
  );
  const refresh = useCallback(
    () =>
      api.webhookDeliveries(bot.id, webhook.id).then((loaded) => {
        setDeliveries(loaded);
        setError(null);
      }, fail),
    [bot.id, webhook.id, fail],
  );

  // What was just sent gets its answer without a click.
  useEffect(() => {
    if (!expanded || !deliveries) {
      return;
    }
    const leaving = deliveries.some(
      (delivery) =>
        delivery.next_attempt_at !== null &&
        new Date(delivery.next_attempt_at).getTime() < Date.now() + LEAVING_MS,
    );
    if (!leaving) {
      return;
    }
    const timer = window.setTimeout(() => void refresh(), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [expanded, deliveries, refresh]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  };

  /** Send something, then show what becomes of it. */
  const send = (action: () => Promise<WebhookDelivery>) =>
    void run(async () => {
      await action();
      setExpanded(true);
      await refresh();
    });

  const toggle = (enabled: boolean) =>
    void run(async () => {
      onChanged(await api.updateOutgoingWebhook(bot.id, webhook.id, { enabled }));
      if (expanded) {
        await refresh();
      }
    });

  return (
    <li className="grid gap-3 px-5 py-4" aria-label={webhook.url}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <code className="font-mono text-xs font-semibold break-all text-ink">{webhook.url}</code>
          <p className="mt-1.5 flex flex-wrap gap-1.5">
            {webhook.events.map((event) => (
              <Tag key={event}>{text.events[event].label}</Tag>
            ))}
          </p>
        </div>
        <Switch checked={webhook.enabled} disabled={busy} onChange={toggle} label={text.enabled} />
      </div>
      {webhook.over_limit ? (
        <Notice tone="warning">{text.overLimit}</Notice>
      ) : webhook.gave_up_at ? (
        <Notice tone="danger">{text.gaveUp(dateTime(webhook.gave_up_at))}</Notice>
      ) : (
        webhook.enabled &&
        webhook.failing_since && (
          <Notice tone="warning">{text.failing(dateTime(webhook.failing_since))}</Notice>
        )
      )}
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !webhook.enabled || webhook.over_limit}
          onClick={() => send(() => api.testOutgoingWebhook(bot.id, webhook.id))}
        >
          {busy ? <Loader2 className="animate-spin" /> : <Send />}
          {text.test}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
            if (!expanded) {
              void refresh();
            }
          }}
        >
          {expanded ? text.hideDeliveries : text.showDeliveries}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onOpen({ kind: "edit", webhook })}>
          <Pencil />
          {text.edit}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onOpen({ kind: "renew", webhook })}>
          <KeyRound />
          {text.renew}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onOpen({ kind: "delete", webhook })}>
          <Trash2 />
          {text.delete}
        </Button>
      </div>
      {expanded && deliveries && (
        <div className="rounded-md border border-line">
          <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-1.5">
            <p className="text-xs font-medium text-ink-muted">{text.deliveriesTitle}</p>
            <Button variant="ghost" size="sm" onClick={() => void refresh()}>
              <RefreshCw />
              {text.refresh}
            </Button>
          </div>
          {deliveries.length === 0 ? (
            <p className="px-3 py-3 text-sm text-ink-muted">{text.noDelivery}</p>
          ) : (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto">
              {deliveries.map((delivery) => (
                <DeliveryRow
                  key={delivery.id}
                  delivery={delivery}
                  disabled={busy || !webhook.enabled || webhook.over_limit}
                  onReplay={() =>
                    send(() => api.replayWebhookDelivery(bot.id, webhook.id, delivery.id))
                  }
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

function DeliveryRow({
  delivery,
  disabled,
  onReplay,
}: {
  delivery: WebhookDelivery;
  disabled: boolean;
  onReplay: () => void;
}) {
  const { copy } = useI18n();
  const text = copy.outgoingWebhooks;
  const dateTime = useDateTime();
  const event =
    delivery.event === "webhook.test" ? text.testEvent : text.events[delivery.event].label;
  const answer =
    delivery.response_status === null ? delivery.error : text.answered(delivery.response_status);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
          {event}
          <Tag tone={STATUS_TONE[delivery.status]}>{text.statuses[delivery.status]}</Tag>
        </p>
        <p className="mt-0.5 text-xs break-words text-ink-muted">
          {[
            dateTime(delivery.created_at),
            answer,
            delivery.attempts > 0 &&
              delivery.next_attempt_at &&
              text.nextAttempt(dateTime(delivery.next_attempt_at)),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        disabled={disabled}
        onClick={onReplay}
        aria-label={`${text.replay}: ${event}, ${dateTime(delivery.created_at)}`}
      >
        <RotateCw />
        {text.replay}
      </Button>
    </li>
  );
}

function WebhookDialog({
  webhook,
  busy,
  error,
  onSave,
  onClose,
}: {
  /** The webhook to change; `null` for a new one. */
  webhook: OutgoingWebhook | null;
  busy: boolean;
  error: string | null;
  onSave: (asked: NewOutgoingWebhook) => void;
  onClose: () => void;
}) {
  const { copy } = useI18n();
  const text = copy.outgoingWebhooks;
  const id = useId();
  const [url, setUrl] = useState(webhook?.url ?? "");
  const [events, setEvents] = useState(webhook?.events ?? []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave({ url: url.trim(), events });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={webhook ? text.editTitle : text.add}
      description={text.formDescription}
    >
      <form onSubmit={submit} className="grid gap-5">
        <label className="grid gap-1.5 text-sm font-medium" htmlFor={id}>
          {text.address}
          <Input
            id={id}
            type="url"
            inputMode="url"
            pattern="https://.+"
            title={text.addressHint}
            placeholder="https://example.com/disblock"
            required
            spellCheck={false}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <span className="text-xs font-normal text-ink-muted">{text.addressHint}</span>
        </label>
        <fieldset className="grid gap-3" disabled={busy}>
          <legend className="mb-2.5 text-sm font-semibold">{text.eventsTitle}</legend>
          {WEBHOOK_EVENTS.map((kind) => (
            <Choice
              key={kind}
              label={text.events[kind].label}
              hint={text.events[kind].hint}
              control={
                <input
                  type="checkbox"
                  className={CHOICE_CLASS}
                  checked={events.includes(kind)}
                  onChange={(event) =>
                    setEvents(
                      WEBHOOK_EVENTS.filter((item) =>
                        item === kind ? event.target.checked : events.includes(item),
                      ),
                    )
                  }
                />
              }
            />
          ))}
        </fieldset>
        {error && <Notice tone="danger">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {text.cancel}
          </Button>
          <Button type="submit" disabled={busy || !url.trim() || events.length === 0}>
            {busy && <Loader2 className="animate-spin" />}
            {webhook ? text.save : text.create}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({
  title,
  description,
  action,
  destructive = false,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  action: string;
  destructive?: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { copy } = useI18n();
  return (
    <Dialog open onClose={onClose} title={title} description={description}>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          {copy.outgoingWebhooks.cancel}
        </Button>
        <Button
          variant={destructive ? "destructive" : undefined}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy && <Loader2 className="animate-spin" />}
          {action}
        </Button>
      </div>
    </Dialog>
  );
}
