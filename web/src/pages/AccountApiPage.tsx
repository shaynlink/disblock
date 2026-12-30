import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";
import { Loader2, Plus, Trash2, Unplug } from "lucide-react";
import { ApiError, api } from "../api.ts";
import { AccessPicker } from "../components/AccessPicker.tsx";
import { TopBar } from "../components/AppChrome.tsx";
import { ConnectAssistant } from "../components/ConnectAssistant.tsx";
import { Tag } from "../components/Tag.tsx";
import {
  Button,
  CopyButton,
  Dialog,
  Input,
  Notice,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
} from "../components/ui.tsx";
import { LOCALE_META } from "../i18n/locales.ts";
import { givesAccess } from "../lib/apiAccess.ts";
import { SELECT_CLASS } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import {
  API_SCOPES,
  type AppConnection,
  type Bot,
  type CreatedPersonalToken,
  type GivenAccess,
  type PersonalToken,
} from "../types.ts";

const EXPIRY_DAYS = [30, 90, 365] as const;
const DEFAULT_EXPIRY_DAYS = 90;

interface AccessData {
  bots: Bot[];
  connections: AppConnection[];
  tokens: PersonalToken[];
}

/** What the confirmation dialog is about to remove. */
type Removal = { kind: "connection" | "token"; id: string; name: string };

/** The applications the account connected and its own tokens for the public API. */
export function AccountApiPage() {
  const { copy, locale } = useI18n();
  const text = copy.apiAccess;
  const [data, setData] = useState<AccessData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.bots(), api.appConnections(), api.personalTokens()])
      .then(([bots, connections, tokens]) => active && setData({ bots, connections, tokens }))
      .catch((failure: unknown) => {
        if (active) {
          setError(failure instanceof ApiError ? failure.message : text.failed);
        }
      });
    return () => {
      active = false;
    };
  }, [text.failed]);

  const dateFormat = new Intl.DateTimeFormat(LOCALE_META[locale].intl, {
    dateStyle: "medium",
  });
  const date = (value: string) => dateFormat.format(new Date(value));
  const lastUse = (value: string | null) => (value ? text.lastUsed(date(value)) : text.neverUsed);

  const remove = async ({ kind, id }: Removal) => {
    setRemoving(true);
    setError(null);
    try {
      await (kind === "token" ? api.revokePersonalToken(id) : api.disconnectApp(id));
      setData(
        (current) =>
          current && {
            ...current,
            connections: current.connections.filter((item) => item.id !== id),
            tokens: current.tokens.filter((item) => item.id !== id),
          },
      );
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : text.failed);
    } finally {
      setRemoving(false);
      setRemoval(null);
    }
  };

  return (
    <div className="grid max-w-[720px] gap-6">
      <TopBar crumbs={[{ label: copy.nav.account, to: "/account" }, { label: text.title }]} />
      <PageHeader title={text.title} description={text.description} />
      {error && <Notice tone="danger">{error}</Notice>}
      {!data ? (
        !error && (
          <div className="flex justify-center py-12">
            <Loader2 className="size-8 animate-spin text-spark-ink" />
          </div>
        )
      ) : (
        <>
          <ConnectAssistant />

          <Panel>
            <PanelHeader title={text.appsTitle} description={text.appsDescription} />
            <PanelBody>
              <AccessList empty={text.appsEmpty}>
                {data.connections.map((connection) => (
                  <AccessRow
                    key={connection.id}
                    name={connection.client_name}
                    detail={connection.client_host}
                    access={connection}
                    bots={data.bots}
                    facts={[
                      text.createdOn(date(connection.created_at)),
                      lastUse(connection.last_used_at),
                    ]}
                    action={
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`${text.disconnect}: ${connection.client_name}`}
                        onClick={() =>
                          setRemoval({
                            kind: "connection",
                            id: connection.id,
                            name: connection.client_name,
                          })
                        }
                      >
                        <Unplug />
                        {text.disconnect}
                      </Button>
                    }
                  />
                ))}
              </AccessList>
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader
              title={text.tokensTitle}
              description={text.tokensDescription}
              action={
                <Button variant="outline" onClick={() => setCreating(true)}>
                  <Plus />
                  {text.newToken}
                </Button>
              }
            />
            <PanelBody>
              <AccessList empty={text.tokensEmpty}>
                {data.tokens.map((token) => (
                  <AccessRow
                    key={token.id}
                    name={token.name}
                    detail={`…${token.hint}`}
                    access={token}
                    bots={data.bots}
                    facts={[
                      token.expires_at === null
                        ? text.neverExpires
                        : new Date(token.expires_at) <= new Date()
                          ? text.expired
                          : text.expiresOn(date(token.expires_at)),
                      lastUse(token.last_used_at),
                    ]}
                    action={
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`${text.revoke}: ${token.name}`}
                        onClick={() =>
                          setRemoval({ kind: "token", id: token.id, name: token.name })
                        }
                      >
                        <Trash2 />
                        {text.revoke}
                      </Button>
                    }
                  />
                ))}
              </AccessList>
            </PanelBody>
          </Panel>

          {creating && (
            <NewTokenDialog
              bots={data.bots}
              onCreated={({ token: _secret, ...created }) =>
                setData(
                  (current) => current && { ...current, tokens: [created, ...current.tokens] },
                )
              }
              onClose={() => setCreating(false)}
            />
          )}
        </>
      )}

      {removal && (
        <Dialog
          open
          onClose={() => !removing && setRemoval(null)}
          title={
            removal.kind === "token"
              ? text.revokeTitle(removal.name)
              : text.disconnectTitle(removal.name)
          }
          description={
            removal.kind === "token" ? text.revokeDescription : text.disconnectDescription
          }
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoval(null)} disabled={removing}>
              {text.cancel}
            </Button>
            <Button variant="destructive" onClick={() => void remove(removal)} disabled={removing}>
              {removing && <Loader2 className="animate-spin" />}
              {removal.kind === "token" ? text.revoke : text.disconnect}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function AccessList({ empty, children }: { empty: string; children: ReactNode[] }) {
  return children.length === 0 ? (
    <p className="text-sm text-ink-muted">{empty}</p>
  ) : (
    <ul className="divide-y divide-line">{children}</ul>
  );
}

function AccessRow({
  name,
  detail,
  access,
  bots,
  facts,
  action,
}: {
  name: string;
  detail: string | null;
  access: GivenAccess;
  bots: readonly Bot[];
  facts: string[];
  action: ReactNode;
}) {
  const { copy } = useI18n();
  const text = copy.apiAccess;
  const reached = bots.filter((bot) => access.bot_ids?.includes(bot.id)).map((bot) => bot.name);
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-medium break-words">
          {name}
          {detail && (
            <span className="ml-2 font-mono text-xs font-normal text-ink-muted">{detail}</span>
          )}
        </p>
        <p className="mt-1.5 flex flex-wrap gap-1.5">
          {access.scopes.map((scope) => (
            <Tag key={scope} tone={scope === "deploy:production" ? "warning" : "neutral"}>
              {text.scopes[scope].label}
            </Tag>
          ))}
        </p>
        <p className="mt-1.5 text-xs text-ink-muted">
          {[
            access.bot_ids === null ? text.allBotsShort : reached.join(", ") || text.deletedBots,
            ...facts,
          ].join(" · ")}
        </p>
      </div>
      {action}
    </li>
  );
}

function NewTokenDialog({
  bots,
  onCreated,
  onClose,
}: {
  bots: readonly Bot[];
  onCreated: (token: CreatedPersonalToken) => void;
  onClose: () => void;
}) {
  const { copy } = useI18n();
  const text = copy.apiAccess;
  const id = useId();
  const [name, setName] = useState("");
  const [days, setDays] = useState<number | null>(DEFAULT_EXPIRY_DAYS);
  const [access, setAccess] = useState<GivenAccess>({ scopes: ["bots:read"], bot_ids: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedPersonalToken | null>(null);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = await api.createPersonalToken({
        ...access,
        name: name.trim(),
        expires_in_days: days,
      });
      setCreated(token);
      onCreated(token);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : text.failed);
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <Dialog open onClose={onClose} title={text.createdTitle}>
        <Notice tone="warning">{text.createdNotice}</Notice>
        <div className="flex items-center gap-2">
          <Input
            readOnly
            aria-label={text.tokenValue}
            value={created.token}
            onFocus={(event) => event.target.select()}
            className="flex-1 font-mono text-xs"
          />
          <CopyButton value={created.token} />
        </div>
        <div className="flex justify-end">
          <Button onClick={onClose}>{text.done}</Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} title={text.newToken} description={text.newTokenDescription}>
      <form onSubmit={(event) => void create(event)} className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <label className="grid gap-1.5 text-sm font-medium" htmlFor={`${id}-name`}>
            {text.tokenName}
            <Input
              id={`${id}-name`}
              value={name}
              maxLength={100}
              required
              placeholder={text.tokenNamePlaceholder}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium" htmlFor={`${id}-expiry`}>
            {text.expiry}
            <select
              id={`${id}-expiry`}
              value={days ?? ""}
              onChange={(event) =>
                setDays(event.target.value === "" ? null : Number(event.target.value))
              }
              className={SELECT_CLASS}
            >
              {EXPIRY_DAYS.map((value) => (
                <option key={value} value={value}>
                  {text.expiryDays(String(value))}
                </option>
              ))}
              <option value="">{text.expiryNever}</option>
            </select>
          </label>
        </div>
        <AccessPicker
          scopes={API_SCOPES}
          bots={bots}
          value={access}
          onChange={setAccess}
          disabled={busy}
        />
        {error && <Notice tone="danger">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {text.cancel}
          </Button>
          <Button type="submit" disabled={busy || !name.trim() || !givesAccess(access)}>
            {busy && <Loader2 className="animate-spin" />}
            {text.createToken}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
