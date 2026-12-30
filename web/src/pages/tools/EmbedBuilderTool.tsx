import { type ReactNode, use, useId, useMemo, useState } from "react";
import { Download, Plus, RotateCcw, Sparkles, Trash2, Upload } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { loginUrl, trackEvent } from "../../lib/analytics.ts";
import { useSample } from "../../lib/useSample.ts";
import { sayIn } from "../../lib/say.ts";
import {
  type EmbedDraftSpec,
  MAX_DRAFT_BUTTONS,
  draftFromMessage,
  draftMessage,
} from "../../blocks/embedBuilder.ts";
import { DiscordIcon } from "../../components/DiscordIcon.tsx";
import { DiscordMessage } from "../../components/DiscordMessageView.tsx";
import {
  CopyButton,
  TOOL_INPUT,
  TOOL_LABEL,
  TOOL_PANEL,
  ToolLayout,
} from "../../components/ToolLayout.tsx";
import type { Locale } from "../../i18n/locales.ts";
import { type EmbedToolUi, loadToolsCopy } from "../../data/toolsData.ts";
import {
  DiscordJsonReadError,
  colorIntToHex,
  hexToColorInt,
  messageFromJson,
  messageToJson,
} from "../../discord/discordJson.ts";
import { DISCORD_LIMITS } from "../../discord/discordLimits.ts";
import { rememberPendingImport } from "../../lib/pendingImport.ts";
import { appButtonClass, cn, SELECT_CLASS } from "../../lib/styles.ts";
import { useHydrated } from "../../lib/useHydrated.ts";
import type { ButtonStyle } from "../../types.ts";

const SLUG = "discord-embed-builder";
const COLOR_SWATCHES = ["#5865F2", "#57F287", "#FEE75C", "#EB459E", "#ED4245", "#F59E0B"];
const BUTTON_STYLES: ButtonStyle[] = ["primary", "secondary", "success", "danger"];
const AVATAR = "/disblock-icon.png";
/** The JSON's timestamp until the page runs in the browser, so build and browser agree. */
const PRERENDER_SENT_AT = new Date("2026-12-07T12:00:00.000Z");

function initialDraft(ui: EmbedToolUi): EmbedDraftSpec {
  return {
    actionKind: "reply_rich",
    channelId: "{channel.id}",
    ephemeral: false,
    titleUrl: "",
    color: "#5865F2",
    timestamp: true,
    authorUrl: "",
    authorIconUrl: "",
    footerIconUrl: "",
    thumbnailUrl: "",
    imageUrl: "",
    ...structuredClone(ui.sample),
  };
}

/** Every character Discord counts towards an embed's 6,000. */
function embedLength(spec: EmbedDraftSpec): number {
  return (
    spec.title.length +
    spec.description.length +
    spec.authorName.length +
    spec.footerText.length +
    spec.fields.reduce((total, field) => total + field.name.length + field.value.length, 0)
  );
}

function Count({ used, limit, ui }: { used: number; limit: number; ui: EmbedToolUi }) {
  return (
    <span className={cn("text-xs tabular-nums", used > limit ? "text-danger" : "text-ink-faint")}>
      {ui.characters(used, limit)}
    </span>
  );
}

function TextField({
  label,
  value,
  onChange,
  limit,
  ui,
  multiline = false,
  type = "text",
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  limit?: number;
  ui: EmbedToolUi;
  multiline?: boolean;
  type?: "text" | "url";
  hint?: string;
}) {
  const id = useId();
  const over = limit !== undefined && value.length > limit;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className={TOOL_LABEL}>
          {label}
        </label>
        {limit !== undefined && <Count used={value.length} limit={limit} ui={ui} />}
      </div>
      {multiline ? (
        <textarea
          id={id}
          rows={4}
          value={value}
          aria-invalid={over || undefined}
          onChange={(event) => onChange(event.target.value)}
          className={cn(TOOL_INPUT, "min-h-24 resize-y")}
        />
      ) : (
        <input
          id={id}
          type={type}
          inputMode={type === "url" ? "url" : undefined}
          value={value}
          aria-invalid={over || undefined}
          onChange={(event) => onChange(event.target.value)}
          className={TOOL_INPUT}
        />
      )}
      {hint && <p className="mt-1 text-xs text-ink-faint">{hint}</p>}
      {over && <p className="mt-1 text-xs text-danger">{ui.overLimit}</p>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <legend className="mb-3 text-sm font-semibold text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

/** `/tools/discord-embed-builder`. */
export function ToolPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = use(loadToolsCopy(locale));
  const ui = copy.ui[SLUG];
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const hydrated = useHydrated();
  const sample = useMemo(() => initialDraft(ui), [ui]);
  const [draft, setDraft, resetDraft] = useSample(sample);
  const [colorTouched, setColorTouched] = useState(false);
  const queryColor = useMemo(() => {
    if (!hydrated || colorTouched) {
      return null;
    }
    const raw = searchParams.get("color");
    if (!raw) {
      return null;
    }
    const int = hexToColorInt(raw);
    return int !== null ? colorIntToHex(int) : null;
  }, [hydrated, colorTouched, searchParams]);
  const spec = useMemo(
    () => (queryColor ? { ...draft, color: queryColor } : draft),
    [draft, queryColor],
  );
  const [sentAt] = useState(() => new Date());
  const [importText, setImportText] = useState("");
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const importId = useId();
  const colorId = useId();

  const update = <K extends keyof EmbedDraftSpec>(key: K, value: EmbedDraftSpec[K]) => {
    if (key === "color") {
      setColorTouched(true);
    }
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const message = useMemo(() => draftMessage(spec, sayIn(locale)), [spec, locale]);
  const json = useMemo(
    () => JSON.stringify(messageToJson(message, hydrated ? sentAt : PRERENDER_SENT_AT), null, 2),
    [message, hydrated, sentAt],
  );
  const total = embedLength(spec);

  const importJson = () => {
    try {
      setColorTouched(true);
      setDraft((current) => draftFromMessage(current, messageFromJson(importText)));
      setImportStatus({ ok: true, text: ui.imported });
    } catch (error) {
      if (!(error instanceof DiscordJsonReadError)) {
        throw error;
      }
      setImportStatus({ ok: false, text: ui.importErrors[error.reason] });
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "discord-message.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const openInDisblock = () => {
    trackEvent("embed_builder_open_in_disblock", { locale, signed_in: signedIn });
    rememberPendingImport({ kind: "embed", spec });
    if (signedIn) {
      void navigate("/");
    } else {
      window.location.assign(loginUrl());
    }
  };

  return (
    <ToolLayout locale={locale} slug={SLUG} copy={copy} signedIn={signedIn}>
      <div className="grid items-start gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form
          className={cn(TOOL_PANEL, "space-y-5")}
          aria-label={ui.editorHeading}
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-ink">{ui.editorHeading}</h2>
            <button
              type="button"
              onClick={() => {
                setColorTouched(true);
                resetDraft();
                setImportStatus(null);
              }}
              className={appButtonClass("ghost", "sm")}
            >
              <RotateCcw aria-hidden="true" />
              {ui.reset}
            </button>
          </div>

          <Group title={ui.content}>
            <TextField
              label={ui.content}
              value={spec.content}
              onChange={(value) => update("content", value)}
              limit={DISCORD_LIMITS.MAX_MESSAGE_LEN}
              hint={ui.contentHint}
              multiline
              ui={ui}
            />
          </Group>

          <Group title={ui.author}>
            <TextField
              label={ui.authorName}
              value={spec.authorName}
              onChange={(value) => update("authorName", value)}
              limit={DISCORD_LIMITS.MAX_EMBED_AUTHOR_NAME_LEN}
              ui={ui}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label={ui.authorUrl}
                value={spec.authorUrl}
                onChange={(value) => update("authorUrl", value)}
                type="url"
                ui={ui}
              />
              <TextField
                label={ui.authorIconUrl}
                value={spec.authorIconUrl}
                onChange={(value) => update("authorIconUrl", value)}
                type="url"
                ui={ui}
              />
            </div>
          </Group>

          <Group title={ui.embed}>
            <TextField
              label={ui.title}
              value={spec.title}
              onChange={(value) => update("title", value)}
              limit={DISCORD_LIMITS.MAX_EMBED_TITLE_LEN}
              ui={ui}
            />
            <TextField
              label={ui.titleUrl}
              value={spec.titleUrl}
              onChange={(value) => update("titleUrl", value)}
              type="url"
              ui={ui}
            />
            <TextField
              label={ui.description}
              value={spec.description}
              onChange={(value) => update("description", value)}
              limit={DISCORD_LIMITS.MAX_EMBED_DESCRIPTION_LEN}
              multiline
              ui={ui}
            />
            <div>
              <label htmlFor={colorId} className={TOOL_LABEL}>
                {ui.color}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id={colorId}
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(spec.color) ? spec.color : "#5865F2"}
                  onChange={(event) => update("color", event.target.value.toUpperCase())}
                  className="h-9 w-12 cursor-pointer rounded-md border border-line-strong bg-surface-1"
                />
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={ui.colorSwatch(hex)}
                    aria-pressed={spec.color.toUpperCase() === hex}
                    onClick={() => update("color", hex)}
                    className="size-7 rounded-full border border-line-strong ring-offset-2 ring-offset-surface-1 aria-pressed:ring-2 aria-pressed:ring-spark-edge"
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <span className="font-mono text-xs text-ink-muted">{spec.color}</span>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={spec.timestamp}
                onChange={(event) => update("timestamp", event.target.checked)}
                className="size-4 accent-[var(--spark)]"
              />
              {ui.timestamp}
            </label>
          </Group>

          <Group title={ui.fields}>
            {spec.fields.map((field, index) => (
              <div key={index} className="space-y-3 rounded-lg border border-line p-3">
                <TextField
                  label={ui.fieldName}
                  value={field.name}
                  onChange={(value) =>
                    update(
                      "fields",
                      spec.fields.map((item, i) => (i === index ? { ...item, name: value } : item)),
                    )
                  }
                  limit={DISCORD_LIMITS.MAX_EMBED_FIELD_NAME_LEN}
                  ui={ui}
                />
                <TextField
                  label={ui.fieldValue}
                  value={field.value}
                  onChange={(value) =>
                    update(
                      "fields",
                      spec.fields.map((item, i) => (i === index ? { ...item, value } : item)),
                    )
                  }
                  limit={DISCORD_LIMITS.MAX_EMBED_FIELD_VALUE_LEN}
                  multiline
                  ui={ui}
                />
                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={field.inline}
                      onChange={(event) =>
                        update(
                          "fields",
                          spec.fields.map((item, i) =>
                            i === index ? { ...item, inline: event.target.checked } : item,
                          ),
                        )
                      }
                      className="size-4 accent-[var(--spark)]"
                    />
                    {ui.fieldInline}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      update(
                        "fields",
                        spec.fields.filter((_, i) => i !== index),
                      )
                    }
                    className={appButtonClass("ghost", "sm")}
                  >
                    <Trash2 aria-hidden="true" />
                    {ui.removeField(index + 1)}
                  </button>
                </div>
              </div>
            ))}
            {spec.fields.length < DISCORD_LIMITS.MAX_EMBED_FIELDS && (
              <button
                type="button"
                onClick={() =>
                  update("fields", [...spec.fields, { name: "", value: "", inline: false }])
                }
                className={appButtonClass("outline", "sm")}
              >
                <Plus aria-hidden="true" />
                {ui.addField}
              </button>
            )}
          </Group>

          <Group title={ui.images}>
            <TextField
              label={ui.thumbnailUrl}
              value={spec.thumbnailUrl}
              onChange={(value) => update("thumbnailUrl", value)}
              type="url"
              ui={ui}
            />
            <TextField
              label={ui.imageUrl}
              value={spec.imageUrl}
              onChange={(value) => update("imageUrl", value)}
              type="url"
              ui={ui}
            />
          </Group>

          <Group title={ui.footer}>
            <TextField
              label={ui.footerText}
              value={spec.footerText}
              onChange={(value) => update("footerText", value)}
              limit={DISCORD_LIMITS.MAX_EMBED_FOOTER_TEXT_LEN}
              ui={ui}
            />
            <TextField
              label={ui.footerIconUrl}
              value={spec.footerIconUrl}
              onChange={(value) => update("footerIconUrl", value)}
              type="url"
              ui={ui}
            />
          </Group>

          <Group title={ui.buttons}>
            {spec.buttons.map((button, index) => (
              <div
                key={index}
                className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-3"
              >
                <TextField
                  label={ui.buttonLabel}
                  value={button.label}
                  onChange={(value) =>
                    update(
                      "buttons",
                      spec.buttons.map((item, i) =>
                        i === index ? { ...item, label: value } : item,
                      ),
                    )
                  }
                  limit={DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN}
                  ui={ui}
                />
                <ButtonStyleSelect
                  label={ui.buttonStyle}
                  value={button.style}
                  ui={ui}
                  onChange={(style) =>
                    update(
                      "buttons",
                      spec.buttons.map((item, i) => (i === index ? { ...item, style } : item)),
                    )
                  }
                />
                <TextField
                  label={ui.buttonId}
                  value={button.id}
                  onChange={(value) =>
                    update(
                      "buttons",
                      spec.buttons.map((item, i) => (i === index ? { ...item, id: value } : item)),
                    )
                  }
                  limit={DISCORD_LIMITS.MAX_CUSTOM_ID_LEN}
                  ui={ui}
                />
                <button
                  type="button"
                  onClick={() =>
                    update(
                      "buttons",
                      spec.buttons.filter((_, i) => i !== index),
                    )
                  }
                  className={appButtonClass("ghost", "sm", "justify-self-start sm:col-span-3")}
                >
                  <Trash2 aria-hidden="true" />
                  {ui.removeButton(index + 1)}
                </button>
              </div>
            ))}
            {spec.buttons.length < MAX_DRAFT_BUTTONS && (
              <button
                type="button"
                onClick={() =>
                  update("buttons", [
                    ...spec.buttons,
                    { label: "", style: "secondary", id: `button_${spec.buttons.length + 1}` },
                  ])
                }
                className={appButtonClass("outline", "sm")}
              >
                <Plus aria-hidden="true" />
                {ui.addButton}
              </button>
            )}
          </Group>
        </form>

        <div className="space-y-6 lg:sticky lg:top-24">
          <section aria-labelledby="embed-preview-heading" className={TOOL_PANEL}>
            <div className="flex items-baseline justify-between gap-3">
              <h2
                id="embed-preview-heading"
                className="font-display text-lg font-semibold text-ink"
              >
                {ui.previewHeading}
              </h2>
              <span
                className={cn(
                  "text-xs tabular-nums",
                  total > DISCORD_LIMITS.MAX_EMBED_TOTAL_LEN ? "text-danger" : "text-ink-faint",
                )}
              >
                {ui.totalCharacters(total, DISCORD_LIMITS.MAX_EMBED_TOTAL_LEN)}
              </span>
            </div>
            <div className="mt-4 overflow-hidden rounded-lg bg-[#313338]">
              <DiscordMessage
                locale={locale}
                authorName={ui.botName}
                avatarSrc={AVATAR}
                message={message}
              />
            </div>
          </section>

          <section aria-labelledby="embed-json-heading" className={TOOL_PANEL}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="embed-json-heading" className="font-display text-lg font-semibold text-ink">
                {ui.jsonHeading}
              </h2>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={json} label={ui.copyJson} copiedLabel={copy.common.copied} />
                <button
                  type="button"
                  onClick={download}
                  className={appButtonClass("outline", "sm")}
                >
                  <Download aria-hidden="true" />
                  {ui.downloadJson}
                </button>
              </div>
            </div>
            <p className="mt-1 text-xs text-ink-faint">{ui.jsonHint}</p>
            <pre className="mt-4 max-h-80 overflow-auto rounded-lg border border-line bg-surface-0 p-4 font-mono text-xs leading-relaxed text-ink">
              <code>{json}</code>
            </pre>
          </section>

          <section aria-labelledby="embed-import-heading" className={TOOL_PANEL}>
            <h2 id="embed-import-heading" className="font-display text-lg font-semibold text-ink">
              {ui.importHeading}
            </h2>
            <label htmlFor={importId} className={cn(TOOL_LABEL, "mt-4")}>
              {ui.importLabel}
            </label>
            <textarea
              id={importId}
              rows={4}
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              className={cn(TOOL_INPUT, "font-mono text-xs")}
              spellCheck={false}
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={importJson}
                disabled={!importText.trim()}
                className={appButtonClass("outline", "sm")}
              >
                <Upload aria-hidden="true" />
                {ui.importButton}
              </button>
              {importStatus && (
                <p
                  role="status"
                  className={cn("text-sm", importStatus.ok ? "text-spark-ink" : "text-danger")}
                >
                  {importStatus.text}
                </p>
              )}
            </div>
          </section>

          <section aria-labelledby="embed-open-heading" className={TOOL_PANEL}>
            <h2 id="embed-open-heading" className="font-display text-lg font-semibold text-ink">
              {ui.openHeading}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{ui.openText}</p>
            <button
              type="button"
              onClick={openInDisblock}
              className={appButtonClass("default", "default", "mt-4")}
            >
              {signedIn ? <Sparkles aria-hidden="true" /> : <DiscordIcon />}
              {ui.openButton}
            </button>
          </section>
        </div>
      </div>
    </ToolLayout>
  );
}

function ButtonStyleSelect({
  label,
  value,
  ui,
  onChange,
}: {
  label: string;
  value: ButtonStyle;
  ui: EmbedToolUi;
  onChange: (style: ButtonStyle) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={TOOL_LABEL}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as ButtonStyle)}
        className={cn(SELECT_CLASS, "max-w-full")}
      >
        {BUTTON_STYLES.map((style) => (
          <option key={style} value={style}>
            {ui.buttonStyles[style]}
          </option>
        ))}
      </select>
    </div>
  );
}
