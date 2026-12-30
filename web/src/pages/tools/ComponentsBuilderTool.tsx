import { use, useId, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useNavigate } from "react-router";
import { LOGIN_URL } from "../../api.ts";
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
import { type ComponentsToolUi, loadToolsCopy } from "../../data/toolsData.ts";
import {
  ComponentsJsonError,
  componentEditorAdjustments,
  exportComponentRowsJson,
  parseComponentsJson,
  validateComponentRows,
} from "../../discord/components.ts";
import { DISCORD_LIMITS } from "../../discord/discordLimits.ts";
import { rememberPendingImport } from "../../lib/pendingImport.ts";
import { useSample } from "../../lib/useSample.ts";
import { ADD_BUTTON_CLASS, appButtonClass, cn, SELECT_CLASS } from "../../lib/styles.ts";
import { type Say, sayIn } from "../../lib/say.ts";
import type {
  ButtonSpec,
  ButtonStyle,
  ChannelFilter,
  ActionRowSpec,
  EntitySelectKind,
  SelectOption,
} from "../../types.ts";

const SLUG = "discord-components-builder";
const AVATAR = "/disblock-icon.png";
const BUTTON_STYLES: ButtonStyle[] = ["primary", "secondary", "success", "danger"];
const ENTITY_KINDS: EntitySelectKind[] = ["user", "role", "mentionable", "channel"];
const CHANNEL_FILTERS: ChannelFilter[] = [
  "text",
  "voice",
  "announcement",
  "forum",
  "stage",
  "category",
  "media",
];

function uniqueId(rows: ActionRowSpec[], prefix: string): string {
  const used = new Set<string>();
  for (const row of rows) {
    if (row.type === "buttons") {
      for (const btn of row.buttons) {
        if (btn.type === "action") used.add(btn.id);
      }
    } else {
      used.add(row.id);
    }
  }
  let n = 1;
  while (used.has(`${prefix}_${n}`)) {
    n += 1;
  }
  return `${prefix}_${n}`;
}

/** `/tools/discord-components-builder`. */
export function ToolPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const say = sayIn(locale);
  const copy = use(loadToolsCopy(locale));
  const ui = copy.ui[SLUG];
  const navigate = useNavigate();
  const [content, setContent, resetContent] = useSample(ui.sampleContent);
  const [rows, setRows, resetRows] = useSample<ActionRowSpec[]>(ui.sampleRows);
  const [importText, setImportText] = useState("");
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const contentId = useId();
  const importId = useId();

  const errors = useMemo(() => validateComponentRows(rows), [rows]);
  const adjustments = useMemo(() => componentEditorAdjustments(rows), [rows]);
  const json = useMemo(() => JSON.stringify(exportComponentRowsJson(rows), null, 2), [rows]);

  const updateRow = (index: number, next: ActionRowSpec) =>
    setRows((current) => current.map((row, i) => (i === index ? next : row)));

  const removeRow = (index: number) => setRows((current) => current.filter((_, i) => i !== index));

  const addButtonRow = () => {
    if (rows.length >= DISCORD_LIMITS.MAX_COMPONENT_ROWS) return;
    setRows((current) => [
      ...current,
      {
        type: "buttons",
        buttons: [
          {
            type: "action",
            id: uniqueId(current, "btn"),
            label: say("Click me", "Cliquez ici"),
            style: "primary",
            disabled: false,
          },
        ],
      },
    ]);
  };

  const addSelectRow = () => {
    if (rows.length >= DISCORD_LIMITS.MAX_COMPONENT_ROWS) return;
    setRows((current) => [
      ...current,
      {
        type: "select_menu",
        id: uniqueId(current, "menu"),
        placeholder: say("Choose an option…", "Choisissez une option…"),
        min_values: 1,
        max_values: 1,
        disabled: false,
        options: [{ label: say("Option 1", "Option 1"), value: "option_1", default: false }],
      },
    ]);
  };

  const addEntitySelectRow = () => {
    if (rows.length >= DISCORD_LIMITS.MAX_COMPONENT_ROWS) return;
    setRows((current) => [
      ...current,
      {
        type: "entity_select_menu",
        id: uniqueId(current, "picker"),
        kind: "role",
        placeholder: say("Pick a role…", "Choisissez un rôle…"),
        min_values: 1,
        max_values: 1,
        disabled: false,
      },
    ]);
  };

  const importJson = () => {
    try {
      const result = parseComponentsJson(importText);
      setRows(result.rows);
      if (result.content !== undefined) {
        setContent(result.content);
      }
      setImportStatus({ ok: true, text: ui.imported });
    } catch (error) {
      if (!(error instanceof ComponentsJsonError)) {
        throw error;
      }
      setImportStatus({ ok: false, text: ui.importErrors[error.reason] });
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "discord-components.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const openInDisblock = () => {
    rememberPendingImport({ kind: "components", spec: { content, rows } });
    if (signedIn) {
      void navigate("/");
    } else {
      window.location.assign(LOGIN_URL);
    }
  };

  return (
    <ToolLayout locale={locale} slug={SLUG} copy={copy} signedIn={signedIn}>
      <div className="grid items-start gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <form
          className={cn(TOOL_PANEL, "space-y-5")}
          aria-label={ui.editorHeading}
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">{ui.editorHeading}</h2>
              <p className="text-xs text-ink-faint tabular-nums">
                {ui.rowsCount(rows.length, DISCORD_LIMITS.MAX_COMPONENT_ROWS)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetContent();
                resetRows();
                setImportStatus(null);
              }}
              className={appButtonClass("ghost", "sm")}
            >
              <RotateCcw aria-hidden="true" />
              {ui.reset}
            </button>
          </div>

          <div>
            <label htmlFor={contentId} className={TOOL_LABEL}>
              {ui.contentLabel}
            </label>
            <input
              id={contentId}
              type="text"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              className={TOOL_INPUT}
            />
            <p className="mt-1 text-xs text-ink-faint">{ui.contentHint}</p>
          </div>

          <div className="space-y-4">
            {rows.map((row, rowIndex) => (
              <RowEditor
                key={rowIndex}
                row={row}
                rowIndex={rowIndex}
                allRows={rows}
                ui={ui}
                say={say}
                onChange={(next) => updateRow(rowIndex, next)}
                onRemove={() => removeRow(rowIndex)}
              />
            ))}
          </div>

          {rows.length < DISCORD_LIMITS.MAX_COMPONENT_ROWS && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <button type="button" onClick={addButtonRow} className={ADD_BUTTON_CLASS}>
                <Plus aria-hidden="true" />
                {ui.addButtonRow}
              </button>
              <button type="button" onClick={addSelectRow} className={ADD_BUTTON_CLASS}>
                <Plus aria-hidden="true" />
                {ui.addSelectRow}
              </button>
              <button type="button" onClick={addEntitySelectRow} className={ADD_BUTTON_CLASS}>
                <Plus aria-hidden="true" />
                {ui.addEntitySelectRow}
              </button>
            </div>
          )}
        </form>

        <div className="space-y-6 lg:sticky lg:top-24">
          <section aria-labelledby="components-preview-heading" className={TOOL_PANEL}>
            <h2
              id="components-preview-heading"
              className="font-display text-lg font-semibold text-ink"
            >
              {ui.previewHeading}
            </h2>
            <div className="mt-4 overflow-hidden rounded-lg bg-[#313338]">
              <DiscordMessage
                locale={locale}
                authorName={ui.botName}
                avatarSrc={AVATAR}
                message={{ content: content || ui.sampleContent, embeds: [], components: rows }}
              />
            </div>
          </section>

          <section aria-labelledby="components-validation-heading" className={TOOL_PANEL}>
            <h2
              id="components-validation-heading"
              className="font-display text-lg font-semibold text-ink"
            >
              {ui.validationHeading}
            </h2>
            {errors.length === 0 ? (
              <p className="mt-3 flex items-start gap-2 text-sm text-spark-ink" role="status">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {ui.validationOk}
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm" role="status">
                {errors.map((err, index) => (
                  <li
                    key={`${err.path}-${err.code}-${index}`}
                    className="flex items-start gap-2 text-danger"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                      <code className="mr-1.5 rounded bg-surface-0 px-1 py-0.5 font-mono text-xs text-ink">
                        {err.path}
                      </code>
                      {ui.errors[err.code](err.value ?? "none")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="components-json-heading" className={TOOL_PANEL}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="components-json-heading"
                className="font-display text-lg font-semibold text-ink"
              >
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
            <pre className="mt-4 max-h-72 overflow-auto rounded-lg border border-line bg-surface-0 p-4 font-mono text-xs leading-relaxed text-ink">
              <code>{json}</code>
            </pre>
          </section>

          <section aria-labelledby="components-import-heading" className={TOOL_PANEL}>
            <h2
              id="components-import-heading"
              className="font-display text-lg font-semibold text-ink"
            >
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

          <section aria-labelledby="components-open-heading" className={TOOL_PANEL}>
            <h2
              id="components-open-heading"
              className="font-display text-lg font-semibold text-ink"
            >
              {ui.openHeading}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{ui.openText}</p>
            {adjustments.length > 0 && (
              <div className="mt-3 rounded-lg border border-line bg-surface-0 p-3 text-xs text-ink-muted">
                <p className="font-medium text-ink">{ui.adjustmentsNote}</p>
                <ul className="mt-1 list-disc pl-4">
                  {adjustments.map((item) => (
                    <li key={item}>{ui.adjustments[item]}</li>
                  ))}
                </ul>
              </div>
            )}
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

function RowEditor({
  row,
  rowIndex,
  allRows,
  ui,
  say,
  onChange,
  onRemove,
}: {
  row: ActionRowSpec;
  rowIndex: number;
  allRows: ActionRowSpec[];
  ui: ComponentsToolUi;
  say: Say;
  onChange: (next: ActionRowSpec) => void;
  onRemove: () => void;
}) {
  const rowKindLabel =
    row.type === "buttons"
      ? ui.buttonsRowLabel
      : row.type === "select_menu"
        ? ui.selectRowLabel
        : ui.entitySelectRowLabel;

  return (
    <fieldset className="space-y-4 rounded-lg border border-line bg-surface-0/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <legend className="text-sm font-semibold text-ink">
          {ui.rowTitle(rowIndex + 1)} · {rowKindLabel}
        </legend>
        <button type="button" onClick={onRemove} className={appButtonClass("ghost", "sm")}>
          <Trash2 aria-hidden="true" />
          {ui.removeRow(rowIndex + 1)}
        </button>
      </div>

      {row.type === "buttons" ? (
        <div className="space-y-3">
          {row.buttons.map((button, btnIndex) => (
            <ButtonEditor
              key={btnIndex}
              button={button}
              index={btnIndex}
              ui={ui}
              onChange={(nextBtn) =>
                onChange({
                  type: "buttons",
                  buttons: row.buttons.map((item, i) => (i === btnIndex ? nextBtn : item)),
                })
              }
              onRemove={() =>
                onChange({
                  type: "buttons",
                  buttons: row.buttons.filter((_, i) => i !== btnIndex),
                })
              }
            />
          ))}
          {row.buttons.length < DISCORD_LIMITS.MAX_ROW_BUTTONS && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  type: "buttons",
                  buttons: [
                    ...row.buttons,
                    {
                      type: "action",
                      id: uniqueId(allRows, "btn"),
                      label: say("Button", "Bouton"),
                      style: "secondary",
                      disabled: false,
                    },
                  ],
                })
              }
              className={ADD_BUTTON_CLASS}
            >
              <Plus aria-hidden="true" />
              {ui.addButton}
            </button>
          )}
        </div>
      ) : row.type === "select_menu" ? (
        <SelectMenuEditor row={row} ui={ui} say={say} onChange={onChange} />
      ) : (
        <EntitySelectEditor row={row} ui={ui} onChange={onChange} />
      )}
    </fieldset>
  );
}

function ButtonEditor({
  button,
  index,
  ui,
  onChange,
  onRemove,
}: {
  button: ButtonSpec;
  index: number;
  ui: ComponentsToolUi;
  onChange: (next: ButtonSpec) => void;
  onRemove: () => void;
}) {
  const ids = {
    kind: useId(),
    label: useId(),
    style: useId(),
    idOrUrl: useId(),
    emoji: useId(),
  };

  return (
    <div className="grid grid-cols-1 gap-3 rounded-md border border-line bg-surface-1 p-3 sm:grid-cols-2">
      <div>
        <label htmlFor={ids.kind} className={TOOL_LABEL}>
          {ui.buttonKindLabel}
        </label>
        <select
          id={ids.kind}
          value={button.type}
          onChange={(event) => {
            const kind = event.target.value as ButtonSpec["type"];
            if (kind === "link") {
              onChange({
                type: "link",
                url: "https://disblock.org",
                label: button.label,
                emoji: button.emoji,
                disabled: button.disabled,
              });
            } else {
              onChange({
                type: "action",
                id: `btn_${index + 1}`,
                label: button.label,
                emoji: button.emoji,
                style: "primary",
                disabled: button.disabled,
              });
            }
          }}
          className={cn(SELECT_CLASS, "max-w-full")}
        >
          <option value="action">{ui.buttonKinds.action}</option>
          <option value="link">{ui.buttonKinds.link}</option>
        </select>
      </div>

      {button.type === "action" ? (
        <div>
          <label htmlFor={ids.style} className={TOOL_LABEL}>
            {ui.buttonStyle}
          </label>
          <select
            id={ids.style}
            value={button.style}
            onChange={(event) => onChange({ ...button, style: event.target.value as ButtonStyle })}
            className={cn(SELECT_CLASS, "max-w-full")}
          >
            {BUTTON_STYLES.map((style) => (
              <option key={style} value={style}>
                {ui.buttonStyles[style]}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="flex items-end">
          <p className="text-xs text-ink-faint">{ui.buttonKinds.link}</p>
        </div>
      )}

      <div>
        <label htmlFor={ids.label} className={TOOL_LABEL}>
          {ui.buttonLabel}
        </label>
        <input
          id={ids.label}
          type="text"
          value={button.label ?? ""}
          onChange={(event) => onChange({ ...button, label: event.target.value })}
          className={TOOL_INPUT}
        />
      </div>

      {button.type === "action" ? (
        <div>
          <label htmlFor={ids.idOrUrl} className={TOOL_LABEL}>
            {ui.buttonId}
          </label>
          <input
            id={ids.idOrUrl}
            type="text"
            value={button.id}
            spellCheck={false}
            onChange={(event) => onChange({ ...button, id: event.target.value })}
            className={cn(TOOL_INPUT, "font-mono")}
          />
        </div>
      ) : (
        <div>
          <label htmlFor={ids.idOrUrl} className={TOOL_LABEL}>
            {ui.buttonUrl}
          </label>
          <input
            id={ids.idOrUrl}
            type="url"
            inputMode="url"
            value={button.url}
            spellCheck={false}
            onChange={(event) => onChange({ ...button, url: event.target.value })}
            className={cn(TOOL_INPUT, "font-mono")}
          />
        </div>
      )}

      <div>
        <label htmlFor={ids.emoji} className={TOOL_LABEL}>
          {ui.buttonEmoji}
        </label>
        <input
          id={ids.emoji}
          type="text"
          value={button.emoji ?? ""}
          onChange={(event) => onChange({ ...button, emoji: event.target.value || undefined })}
          className={TOOL_INPUT}
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={button.disabled}
            onChange={(event) => onChange({ ...button, disabled: event.target.checked })}
            className="size-4 accent-[var(--spark)]"
          />
          {ui.disabledLabel}
        </label>
        <button type="button" onClick={onRemove} className={appButtonClass("ghost", "sm")}>
          <Trash2 aria-hidden="true" />
          {ui.removeButton(index + 1)}
        </button>
      </div>
    </div>
  );
}

function SelectMenuEditor({
  row,
  ui,
  say,
  onChange,
}: {
  row: Extract<ActionRowSpec, { type: "select_menu" }>;
  ui: ComponentsToolUi;
  say: Say;
  onChange: (next: ActionRowSpec) => void;
}) {
  const ids = { id: useId(), placeholder: useId(), min: useId(), max: useId() };

  const updateOption = (optIndex: number, next: SelectOption) =>
    onChange({
      ...row,
      options: row.options.map((opt, i) => (i === optIndex ? next : opt)),
    });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={ids.id} className={TOOL_LABEL}>
            {ui.menuId}
          </label>
          <input
            id={ids.id}
            type="text"
            value={row.id}
            spellCheck={false}
            onChange={(event) => onChange({ ...row, id: event.target.value })}
            className={cn(TOOL_INPUT, "font-mono")}
          />
        </div>
        <div>
          <label htmlFor={ids.placeholder} className={TOOL_LABEL}>
            {ui.placeholderLabel}
          </label>
          <input
            id={ids.placeholder}
            type="text"
            value={row.placeholder ?? ""}
            onChange={(event) => onChange({ ...row, placeholder: event.target.value || undefined })}
            className={TOOL_INPUT}
          />
        </div>
        <div>
          <label htmlFor={ids.min} className={TOOL_LABEL}>
            {ui.minValuesLabel}
          </label>
          <input
            id={ids.min}
            type="number"
            min={0}
            max={DISCORD_LIMITS.MAX_SELECT_OPTIONS}
            value={row.min_values ?? 1}
            onChange={(event) => onChange({ ...row, min_values: Number(event.target.value) })}
            className={TOOL_INPUT}
          />
        </div>
        <div>
          <label htmlFor={ids.max} className={TOOL_LABEL}>
            {ui.maxValuesLabel}
          </label>
          <input
            id={ids.max}
            type="number"
            min={1}
            max={DISCORD_LIMITS.MAX_SELECT_OPTIONS}
            value={row.max_values ?? 1}
            onChange={(event) => onChange({ ...row, max_values: Number(event.target.value) })}
            className={TOOL_INPUT}
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={row.disabled}
          onChange={(event) => onChange({ ...row, disabled: event.target.checked })}
          className="size-4 accent-[var(--spark)]"
        />
        {ui.disabledLabel}
      </label>

      <div className="space-y-2 border-t border-line pt-3">
        <p className="text-xs font-semibold tracking-wide text-ink-faint uppercase">
          {ui.optionsLabel} ({row.options.length}/{DISCORD_LIMITS.MAX_SELECT_OPTIONS})
        </p>
        {row.options.map((opt, optIndex) => (
          <SelectOptionEditor
            key={optIndex}
            option={opt}
            index={optIndex}
            ui={ui}
            onChange={(next) => updateOption(optIndex, next)}
            onRemove={() =>
              onChange({ ...row, options: row.options.filter((_, i) => i !== optIndex) })
            }
          />
        ))}
        {row.options.length < DISCORD_LIMITS.MAX_SELECT_OPTIONS && (
          <button
            type="button"
            onClick={() =>
              onChange({
                ...row,
                options: [
                  ...row.options,
                  {
                    label: say("Option {value}", "Option {value}", {
                      value: row.options.length + 1,
                    }),
                    value: `option_${row.options.length + 1}`,
                    default: false,
                  },
                ],
              })
            }
            className={ADD_BUTTON_CLASS}
          >
            <Plus aria-hidden="true" />
            {ui.addOption}
          </button>
        )}
      </div>
    </div>
  );
}

function SelectOptionEditor({
  option,
  index,
  ui,
  onChange,
  onRemove,
}: {
  option: SelectOption;
  index: number;
  ui: ComponentsToolUi;
  onChange: (next: SelectOption) => void;
  onRemove: () => void;
}) {
  const ids = { label: useId(), value: useId(), desc: useId(), emoji: useId() };
  return (
    <div className="grid grid-cols-1 gap-3 rounded-md border border-line bg-surface-1 p-3 sm:grid-cols-2">
      <div>
        <label htmlFor={ids.label} className={TOOL_LABEL}>
          {ui.optionLabel}
        </label>
        <input
          id={ids.label}
          type="text"
          value={option.label}
          onChange={(event) => onChange({ ...option, label: event.target.value })}
          className={TOOL_INPUT}
        />
      </div>
      <div>
        <label htmlFor={ids.value} className={TOOL_LABEL}>
          {ui.optionValue}
        </label>
        <input
          id={ids.value}
          type="text"
          value={option.value}
          spellCheck={false}
          onChange={(event) => onChange({ ...option, value: event.target.value })}
          className={cn(TOOL_INPUT, "font-mono")}
        />
      </div>
      <div>
        <label htmlFor={ids.desc} className={TOOL_LABEL}>
          {ui.optionDescription}
        </label>
        <input
          id={ids.desc}
          type="text"
          value={option.description ?? ""}
          onChange={(event) =>
            onChange({ ...option, description: event.target.value || undefined })
          }
          className={TOOL_INPUT}
        />
      </div>
      <div>
        <label htmlFor={ids.emoji} className={TOOL_LABEL}>
          {ui.optionEmoji}
        </label>
        <input
          id={ids.emoji}
          type="text"
          value={option.emoji ?? ""}
          onChange={(event) => onChange({ ...option, emoji: event.target.value || undefined })}
          className={TOOL_INPUT}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={option.default}
            onChange={(event) => onChange({ ...option, default: event.target.checked })}
            className="size-4 accent-[var(--spark)]"
          />
          {ui.optionDefault}
        </label>
        <button type="button" onClick={onRemove} className={appButtonClass("ghost", "sm")}>
          <Trash2 aria-hidden="true" />
          {ui.removeOption(index + 1)}
        </button>
      </div>
    </div>
  );
}

function EntitySelectEditor({
  row,
  ui,
  onChange,
}: {
  row: Extract<ActionRowSpec, { type: "entity_select_menu" }>;
  ui: ComponentsToolUi;
  onChange: (next: ActionRowSpec) => void;
}) {
  const ids = { kind: useId(), id: useId(), placeholder: useId(), min: useId(), max: useId() };

  const toggleChannelType = (channelType: ChannelFilter, checked: boolean) => {
    const current = row.channel_types ?? [];
    const next = checked
      ? [...current, channelType]
      : current.filter((item) => item !== channelType);
    onChange({ ...row, channel_types: next.length > 0 ? next : undefined });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={ids.kind} className={TOOL_LABEL}>
            {ui.entityKindLabel}
          </label>
          <select
            id={ids.kind}
            value={row.kind}
            onChange={(event) => {
              const kind = event.target.value as EntitySelectKind;
              onChange({
                ...row,
                kind,
                channel_types: kind === "channel" ? row.channel_types : undefined,
              });
            }}
            className={cn(SELECT_CLASS, "max-w-full")}
          >
            {ENTITY_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {ui.entityKinds[kind]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={ids.id} className={TOOL_LABEL}>
            {ui.menuId}
          </label>
          <input
            id={ids.id}
            type="text"
            value={row.id}
            spellCheck={false}
            onChange={(event) => onChange({ ...row, id: event.target.value })}
            className={cn(TOOL_INPUT, "font-mono")}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={ids.placeholder} className={TOOL_LABEL}>
            {ui.placeholderLabel}
          </label>
          <input
            id={ids.placeholder}
            type="text"
            value={row.placeholder ?? ""}
            onChange={(event) => onChange({ ...row, placeholder: event.target.value || undefined })}
            className={TOOL_INPUT}
          />
        </div>
        <div>
          <label htmlFor={ids.min} className={TOOL_LABEL}>
            {ui.minValuesLabel}
          </label>
          <input
            id={ids.min}
            type="number"
            min={0}
            max={DISCORD_LIMITS.MAX_SELECT_OPTIONS}
            value={row.min_values ?? 1}
            onChange={(event) => onChange({ ...row, min_values: Number(event.target.value) })}
            className={TOOL_INPUT}
          />
        </div>
        <div>
          <label htmlFor={ids.max} className={TOOL_LABEL}>
            {ui.maxValuesLabel}
          </label>
          <input
            id={ids.max}
            type="number"
            min={1}
            max={DISCORD_LIMITS.MAX_SELECT_OPTIONS}
            value={row.max_values ?? 1}
            onChange={(event) => onChange({ ...row, max_values: Number(event.target.value) })}
            className={TOOL_INPUT}
          />
        </div>
      </div>

      {row.kind === "channel" && (
        <fieldset>
          <legend className={TOOL_LABEL}>{ui.channelTypesLabel}</legend>
          <div className="flex flex-wrap gap-3">
            {CHANNEL_FILTERS.map((ch) => (
              <label key={ch} className="flex items-center gap-1.5 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={row.channel_types?.includes(ch) ?? false}
                  onChange={(event) => toggleChannelType(ch, event.target.checked)}
                  className="size-4 accent-[var(--spark)]"
                />
                {ui.channelTypes[ch]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={row.disabled}
          onChange={(event) => onChange({ ...row, disabled: event.target.checked })}
          className="size-4 accent-[var(--spark)]"
        />
        {ui.disabledLabel}
      </label>
    </div>
  );
}
