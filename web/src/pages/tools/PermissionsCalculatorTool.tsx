import { use, useId, useMemo, useState } from "react";
import { ExternalLink, TriangleAlert } from "lucide-react";
import {
  CopyButton,
  TOOL_INPUT,
  TOOL_LABEL,
  TOOL_PANEL,
  ToolLayout,
} from "../../components/ToolLayout.tsx";
import type { Locale } from "../../i18n/locales.ts";
import { type PermissionPreset, loadToolsCopy } from "../../data/toolsData.ts";
import {
  DISBLOCK_BOT_PERMISSIONS,
  OAUTH_SCOPES,
  type OAuthScope,
  PERMISSION_FLAGS,
  PERMISSION_GROUPS,
  type PermissionKey,
  fromBitfield,
  inviteUrl,
  parseBitfield,
  permissionValue,
  toBitfield,
  unknownBits,
} from "../../discord/permissions.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";
import { pairText } from "../../i18n/catalog.ts";

const SLUG = "discord-permissions-calculator";
const PRESET_ORDER: PermissionPreset[] = ["disblock", "moderation", "readOnly", "administrator"];

const PRESETS: Record<PermissionPreset, bigint> = {
  disblock: DISBLOCK_BOT_PERMISSIONS,
  moderation: toBitfield([
    "VIEW_CHANNEL",
    "SEND_MESSAGES",
    "EMBED_LINKS",
    "READ_MESSAGE_HISTORY",
    "MANAGE_MESSAGES",
    "KICK_MEMBERS",
    "BAN_MEMBERS",
    "MODERATE_MEMBERS",
    "MANAGE_ROLES",
    "VIEW_AUDIT_LOG",
  ]),
  readOnly: toBitfield(["VIEW_CHANNEL", "READ_MESSAGE_HISTORY"]),
  administrator: toBitfield(["ADMINISTRATOR"]),
};

const SNOWFLAKE = /^\d{17,20}$/;
const ADMINISTRATOR = permissionValue("ADMINISTRATOR");

/** `/tools/discord-permissions-calculator`. */
export function ToolPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = use(loadToolsCopy(locale));
  const ui = copy.ui[SLUG];
  const [bitfield, setBitfield] = useState(DISBLOCK_BOT_PERMISSIONS);
  const [typed, setTyped] = useState<string | null>(null);
  const [clientId, setClientId] = useState("");
  const [guildId, setGuildId] = useState("");
  const [scopes, setScopes] = useState<readonly OAuthScope[]>(OAUTH_SCOPES);
  const ids = { bitfield: useId(), client: useId(), guild: useId(), flag: useId() };

  const selected = useMemo(() => new Set<PermissionKey>(fromBitfield(bitfield)), [bitfield]);
  const unknown = unknownBits(bitfield);
  const typedInvalid = typed !== null && parseBitfield(typed) === null;
  const clientValid = SNOWFLAKE.test(clientId.trim());
  const guildValid = !guildId.trim() || SNOWFLAKE.test(guildId.trim());
  const link =
    clientValid && guildValid && scopes.length > 0
      ? inviteUrl({
          clientId: clientId.trim(),
          permissions: bitfield,
          scopes,
          guildId: guildId.trim() || undefined,
        })
      : null;

  const setAll = (value: bigint) => {
    setBitfield(value);
    setTyped(null);
  };

  const toggle = (key: PermissionKey, on: boolean) => {
    const value = permissionValue(key);
    setAll(on ? bitfield | value : bitfield & ~value);
  };

  return (
    <ToolLayout locale={locale} slug={SLUG} copy={copy} signedIn={signedIn}>
      <div className="grid items-start gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className={cn(TOOL_PANEL, "space-y-6")}>
          <div>
            <label htmlFor={ids.bitfield} className={TOOL_LABEL}>
              {ui.bitfieldLabel}
            </label>
            <input
              id={ids.bitfield}
              inputMode="numeric"
              value={typed ?? bitfield.toString()}
              aria-invalid={typedInvalid || undefined}
              aria-describedby={`${ids.bitfield}-hint`}
              onChange={(event) => {
                const text = event.target.value;
                setTyped(text);
                const parsed = parseBitfield(text);
                if (parsed !== null) {
                  setBitfield(parsed);
                }
              }}
              className={cn(TOOL_INPUT, "font-mono text-base")}
            />
            <p id={`${ids.bitfield}-hint`} className="mt-1 text-xs text-ink-faint">
              {typedInvalid ? (
                <span className="text-danger">{ui.invalidBitfield}</span>
              ) : (
                ui.bitfieldHint
              )}
            </p>
            {unknown !== 0n && (
              <p className="mt-2 text-xs text-warning">{ui.unknownBits(unknown.toString())}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[13px] font-medium text-ink">{ui.presetsLabel}</span>
            {PRESET_ORDER.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={bitfield === PRESETS[preset]}
                onClick={() => setAll(PRESETS[preset])}
                className={appButtonClass(
                  bitfield === PRESETS[preset] ? "secondary" : "outline",
                  "sm",
                )}
              >
                {ui.presets[preset]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <p className="text-sm text-ink-muted" aria-live="polite">
              {ui.selected(selected.size)}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAll(toBitfield(PERMISSION_FLAGS.map((flag) => flag.key)))}
                className={appButtonClass("ghost", "sm")}
              >
                {ui.selectAll}
              </button>
              <button
                type="button"
                onClick={() => setAll(0n)}
                className={appButtonClass("ghost", "sm")}
              >
                {ui.clear}
              </button>
            </div>
          </div>

          {(bitfield & ADMINISTRATOR) !== 0n && (
            <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-ink">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              {ui.administratorWarning}
            </p>
          )}

          <div className="grid gap-6 sm:grid-cols-2">
            {PERMISSION_GROUPS.map((group) => (
              <fieldset key={group}>
                <legend className="mb-2 text-xs font-semibold tracking-[0.08em] text-ink-faint uppercase">
                  {ui.groups[group]}
                </legend>
                <ul className="space-y-1.5">
                  {PERMISSION_FLAGS.filter((flag) => flag.group === group).map((flag) => (
                    <li key={flag.key}>
                      <label className="flex items-start gap-2 text-sm text-ink">
                        <input
                          type="checkbox"
                          checked={selected.has(flag.key)}
                          onChange={(event) => toggle(flag.key, event.target.checked)}
                          aria-describedby={`${ids.flag}-${flag.key}`}
                          className="mt-0.5 size-4 shrink-0 accent-[var(--spark)]"
                        />
                        <span>
                          {pairText(flag.label, locale)}{" "}
                          <span
                            id={`${ids.flag}-${flag.key}`}
                            aria-hidden="true"
                            className="ml-1 font-mono text-[11px] text-ink-faint"
                          >
                            {flag.key}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>
        </div>

        <section
          aria-labelledby="invite-heading"
          className={cn(TOOL_PANEL, "space-y-5 lg:sticky lg:top-24")}
        >
          <h2 id="invite-heading" className="font-display text-lg font-semibold text-ink">
            {ui.inviteHeading}
          </h2>
          <div>
            <label htmlFor={ids.client} className={TOOL_LABEL}>
              {ui.clientIdLabel}
            </label>
            <input
              id={ids.client}
              inputMode="numeric"
              value={clientId}
              aria-invalid={(clientId.trim() !== "" && !clientValid) || undefined}
              onChange={(event) => setClientId(event.target.value)}
              className={cn(TOOL_INPUT, "font-mono")}
            />
            <p className="mt-1 text-xs text-ink-faint">
              {clientId.trim() !== "" && !clientValid ? (
                <span className="text-danger">{ui.invalidClientId}</span>
              ) : (
                ui.clientIdHint
              )}
            </p>
          </div>
          <div>
            <label htmlFor={ids.guild} className={TOOL_LABEL}>
              {ui.guildIdLabel}
            </label>
            <input
              id={ids.guild}
              inputMode="numeric"
              value={guildId}
              aria-invalid={!guildValid || undefined}
              onChange={(event) => setGuildId(event.target.value)}
              className={cn(TOOL_INPUT, "font-mono")}
            />
            <p className="mt-1 text-xs text-ink-faint">{ui.guildIdHint}</p>
          </div>
          <fieldset>
            <legend className={TOOL_LABEL}>{ui.scopesLabel}</legend>
            {OAUTH_SCOPES.map((scope) => (
              <label key={scope} className="flex items-center gap-2 py-0.5 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={scopes.includes(scope)}
                  onChange={(event) =>
                    setScopes(
                      OAUTH_SCOPES.filter((item) =>
                        item === scope ? event.target.checked : scopes.includes(item),
                      ),
                    )
                  }
                  className="size-4 accent-[var(--spark)]"
                />
                {scope === "bot" ? ui.scopes.bot : ui.scopes.commands}
              </label>
            ))}
          </fieldset>
          <div>
            <p className={TOOL_LABEL}>{ui.inviteLink}</p>
            <p className="rounded-lg border border-line bg-surface-0 p-3 font-mono text-xs break-all text-ink-muted">
              {link ?? inviteUrl({ clientId: "APPLICATION_ID", permissions: bitfield, scopes })}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {link ? (
                <>
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className={appButtonClass("default", "sm")}
                  >
                    <ExternalLink aria-hidden="true" />
                    {ui.openInvite}
                  </a>
                  <CopyButton text={link} label={ui.copyLink} copiedLabel={copy.common.copied} />
                </>
              ) : (
                <CopyButton
                  text={bitfield.toString()}
                  label={`${copy.common.copy} ${bitfield.toString()}`}
                  copiedLabel={copy.common.copied}
                />
              )}
            </div>
          </div>
        </section>
      </div>
    </ToolLayout>
  );
}
