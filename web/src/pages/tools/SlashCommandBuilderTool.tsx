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
import {
  CopyButton,
  TOOL_INPUT,
  TOOL_LABEL,
  TOOL_PANEL,
  ToolLayout,
} from "../../components/ToolLayout.tsx";
import type { Locale } from "../../i18n/locales.ts";
import { type SlashCommandToolUi, loadToolsCopy } from "../../data/toolsData.ts";
import { DISCORD_LIMITS } from "../../discord/discordLimits.ts";
import {
  COMMAND_PERMISSION_VALUES,
  DISCORD_CHANNEL_TYPE_CODES,
  SlashCommandJsonError,
  type SlashCommandDraft,
  type SlashOptionDraft,
  type SlashOptionNodeKind,
  commandCharCount,
  droppedCommandEditorFields,
  parseSlashCommandJson,
  slashCommandCurl,
  slashCommandPutBodyJson,
  toPendingCommandSpec,
  validateSlashCommand,
} from "../../discord/slashCommand.ts";
import { rememberPendingImport } from "../../lib/pendingImport.ts";
import { useSample } from "../../lib/useSample.ts";
import { appButtonClass, cn, SELECT_CLASS } from "../../lib/styles.ts";
import { type Say, sayIn } from "../../lib/say.ts";
import type { CommandPermission, OptionKind } from "../../types.ts";

const SLUG = "discord-slash-command-builder";

const VALUE_KINDS: OptionKind[] = [
  "string",
  "integer",
  "number",
  "boolean",
  "user",
  "channel",
  "role",
  "mentionable",
  "attachment",
];

const PERMISSION_KEYS: CommandPermission[] = [
  "everyone",
  "manage_messages",
  "kick_members",
  "ban_members",
  "moderate_members",
  "manage_channels",
  "manage_roles",
  "manage_guild",
  "administrator",
];

const CONTEXT_ITEMS: Array<{ code: 0 | 1 | 2; key: "guild" | "botDm" | "privateChannel" }> = [
  { code: 0, key: "guild" },
  { code: 1, key: "botDm" },
  { code: 2, key: "privateChannel" },
];

/** `/tools/discord-slash-command-builder`. */
export function ToolPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const say = sayIn(locale);
  const copy = use(loadToolsCopy(locale));
  const ui = copy.ui[SLUG];
  const navigate = useNavigate();
  const [cmd, setCmd, resetCmd] = useSample<SlashCommandDraft>(ui.sample);
  const [appId, setAppId] = useState("");
  const [importText, setImportText] = useState("");
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const ids = {
    name: useId(),
    description: useId(),
    perms: useId(),
    appId: useId(),
    import: useId(),
  };

  const errors = useMemo(() => validateSlashCommand(cmd), [cmd]);
  const totalChars = useMemo(() => commandCharCount(cmd), [cmd]);
  const dropped = useMemo(() => droppedCommandEditorFields(cmd), [cmd]);
  const json = useMemo(() => JSON.stringify(slashCommandPutBodyJson(cmd), null, 2), [cmd]);
  const curl = useMemo(() => slashCommandCurl(cmd, appId || "{application_id}"), [cmd, appId]);

  const hasSubcommands = cmd.options.some(
    (opt) => opt.kind === "subcommand" || opt.kind === "subcommand_group",
  );
  const hasValueOptions = cmd.options.some(
    (opt) => opt.kind !== "subcommand" && opt.kind !== "subcommand_group",
  );

  const selectedPermissionKey: CommandPermission =
    PERMISSION_KEYS.find(
      (key) => COMMAND_PERMISSION_VALUES[key] === cmd.default_member_permissions,
    ) ?? "everyone";

  const toggleContext = (code: 0 | 1 | 2, checked: boolean) => {
    const current = cmd.contexts ?? [];
    const next = checked ? [...current, code] : current.filter((item) => item !== code);
    setCmd((prev) => ({ ...prev, contexts: next.length > 0 ? next : undefined }));
  };

  const addTopNode = (kind: SlashOptionNodeKind) => {
    if (cmd.options.length >= DISCORD_LIMITS.MAX_OPTIONS) return;
    const index = cmd.options.length + 1;
    const node: SlashOptionDraft =
      kind === "subcommand_group"
        ? {
            name: `group_${index}`,
            description: say("Subcommand group", "Groupe de sous-commandes"),
            kind: "subcommand_group",
            required: false,
            options: [
              {
                name: "action",
                description: say("Run action", "Lancer l'action"),
                kind: "subcommand",
                required: false,
                options: [],
              },
            ],
          }
        : kind === "subcommand"
          ? {
              name: `sub_${index}`,
              description: say("Run subcommand", "Lancer la sous-commande"),
              kind: "subcommand",
              required: false,
              options: [],
            }
          : {
              name: `option_${index}`,
              description: say("Option description", "Description de l'option"),
              kind,
              required: false,
            };
    setCmd((prev) => ({ ...prev, options: [...prev.options, node] }));
  };

  const importJson = () => {
    try {
      const result = parseSlashCommandJson(importText);
      setCmd(result.command);
      setImportStatus({ ok: true, text: ui.imported });
    } catch (error) {
      if (!(error instanceof SlashCommandJsonError)) {
        throw error;
      }
      setImportStatus({ ok: false, text: ui.importErrors[error.reason] });
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${cmd.name || "slash-command"}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const openInDisblock = () => {
    rememberPendingImport({ kind: "command", spec: toPendingCommandSpec(cmd) });
    if (signedIn) {
      void navigate("/");
    } else {
      window.location.assign(LOGIN_URL);
    }
  };

  return (
    <ToolLayout locale={locale} slug={SLUG} copy={copy} signedIn={signedIn}>
      <div className="grid items-start gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)]">
        <form
          className={cn(TOOL_PANEL, "space-y-5")}
          aria-label={ui.editorHeading}
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">{ui.editorHeading}</h2>
              <p
                className={cn(
                  "text-xs tabular-nums",
                  totalChars > DISCORD_LIMITS.MAX_COMMAND_TOTAL_LEN
                    ? "text-danger"
                    : "text-ink-faint",
                )}
              >
                {ui.totalChars(totalChars, DISCORD_LIMITS.MAX_COMMAND_TOTAL_LEN)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetCmd();
                setImportStatus(null);
              }}
              className={appButtonClass("ghost", "sm")}
            >
              <RotateCcw aria-hidden="true" />
              {ui.reset}
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={ids.name} className={TOOL_LABEL}>
                {ui.nameLabel}
              </label>
              <input
                id={ids.name}
                type="text"
                value={cmd.name}
                spellCheck={false}
                autoCapitalize="none"
                onChange={(event) => setCmd((prev) => ({ ...prev, name: event.target.value }))}
                className={cn(TOOL_INPUT, "font-mono")}
              />
              <p className="mt-1 text-xs text-ink-faint">{ui.nameHint}</p>
            </div>

            <div>
              <label htmlFor={ids.perms} className={TOOL_LABEL}>
                {ui.permissionsLabel}
              </label>
              <select
                id={ids.perms}
                value={selectedPermissionKey}
                onChange={(event) => {
                  const key = event.target.value as CommandPermission;
                  setCmd((prev) => ({
                    ...prev,
                    default_member_permissions: COMMAND_PERMISSION_VALUES[key],
                  }));
                }}
                className={cn(SELECT_CLASS, "max-w-full")}
              >
                {PERMISSION_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {ui.permissions[key]}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor={ids.description} className={TOOL_LABEL}>
                {ui.descriptionLabel}
              </label>
              <input
                id={ids.description}
                type="text"
                value={cmd.description}
                onChange={(event) =>
                  setCmd((prev) => ({ ...prev, description: event.target.value }))
                }
                className={TOOL_INPUT}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
            <fieldset>
              <legend className={TOOL_LABEL}>{ui.contextsLabel}</legend>
              <div className="flex flex-wrap gap-3">
                {CONTEXT_ITEMS.map(({ code, key }) => (
                  <label key={code} className="flex items-center gap-1.5 text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={cmd.contexts?.includes(code) ?? false}
                      onChange={(event) => toggleContext(code, event.target.checked)}
                      className="size-4 accent-[var(--spark)]"
                    />
                    {ui.contexts[key]}
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={cmd.nsfw === true}
                onChange={(event) =>
                  setCmd((prev) => ({ ...prev, nsfw: event.target.checked || undefined }))
                }
                className="size-4 accent-[var(--spark)]"
              />
              {ui.nsfwLabel}
            </label>
          </div>

          <div className="space-y-4 border-t border-line pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">{ui.optionsHeading}</h3>
              <span className="text-xs text-ink-faint tabular-nums">
                {ui.optionsCount(cmd.options.length, DISCORD_LIMITS.MAX_OPTIONS)}
              </span>
            </div>

            {cmd.options.map((node, index) => (
              <OptionNodeEditor
                key={index}
                node={node}
                index={index}
                depth={0}
                ui={ui}
                say={say}
                onChange={(next) =>
                  setCmd((prev) => ({
                    ...prev,
                    options: prev.options.map((item, i) => (i === index ? next : item)),
                  }))
                }
                onRemove={() =>
                  setCmd((prev) => ({
                    ...prev,
                    options: prev.options.filter((_, i) => i !== index),
                  }))
                }
              />
            ))}

            {cmd.options.length < DISCORD_LIMITS.MAX_OPTIONS && (
              <div className="flex flex-wrap gap-2">
                {!hasSubcommands && (
                  <button
                    type="button"
                    onClick={() => addTopNode("string")}
                    className={appButtonClass("outline", "sm")}
                  >
                    <Plus aria-hidden="true" />
                    {ui.addOption}
                  </button>
                )}
                {!hasValueOptions && (
                  <>
                    <button
                      type="button"
                      onClick={() => addTopNode("subcommand")}
                      className={appButtonClass("outline", "sm")}
                    >
                      <Plus aria-hidden="true" />
                      {ui.addSubcommand}
                    </button>
                    <button
                      type="button"
                      onClick={() => addTopNode("subcommand_group")}
                      className={appButtonClass("outline", "sm")}
                    >
                      <Plus aria-hidden="true" />
                      {ui.addGroup}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </form>

        <div className="space-y-6 lg:sticky lg:top-24">
          <section aria-labelledby="cmd-validation-heading" className={TOOL_PANEL}>
            <h2 id="cmd-validation-heading" className="font-display text-lg font-semibold text-ink">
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

          <section aria-labelledby="cmd-json-heading" className={TOOL_PANEL}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="cmd-json-heading" className="font-display text-lg font-semibold text-ink">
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

          <section aria-labelledby="cmd-curl-heading" className={TOOL_PANEL}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="cmd-curl-heading" className="font-display text-lg font-semibold text-ink">
                {ui.curlHeading}
              </h2>
              <CopyButton text={curl} label={ui.copyCurl} copiedLabel={copy.common.copied} />
            </div>
            <div className="mt-3">
              <label htmlFor={ids.appId} className={TOOL_LABEL}>
                {ui.applicationIdLabel}
              </label>
              <input
                id={ids.appId}
                type="text"
                inputMode="numeric"
                value={appId}
                placeholder="123456789012345678"
                onChange={(event) => setAppId(event.target.value)}
                className={cn(TOOL_INPUT, "font-mono")}
              />
            </div>
            <pre className="mt-3 max-h-56 overflow-auto rounded-lg border border-line bg-surface-0 p-3 font-mono text-xs leading-relaxed text-ink">
              <code>{curl}</code>
            </pre>
          </section>

          <section aria-labelledby="cmd-import-heading" className={TOOL_PANEL}>
            <h2 id="cmd-import-heading" className="font-display text-lg font-semibold text-ink">
              {ui.importHeading}
            </h2>
            <label htmlFor={ids.import} className={cn(TOOL_LABEL, "mt-4")}>
              {ui.importLabel}
            </label>
            <textarea
              id={ids.import}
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

          <section aria-labelledby="cmd-open-heading" className={TOOL_PANEL}>
            <h2 id="cmd-open-heading" className="font-display text-lg font-semibold text-ink">
              {ui.openHeading}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{ui.openText}</p>
            {dropped.length > 0 && (
              <div className="mt-3 rounded-lg border border-line bg-surface-0 p-3 text-xs text-ink-muted">
                <p className="font-medium text-ink">{ui.droppedFieldsHeading}</p>
                <ul className="mt-1 list-disc pl-4">
                  {dropped.map((field) => (
                    <li key={field}>{ui.droppedFields[field]}</li>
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

function OptionNodeEditor({
  node,
  index,
  depth,
  ui,
  say,
  onChange,
  onRemove,
}: {
  node: SlashOptionDraft;
  index: number;
  depth: 0 | 1 | 2;
  ui: SlashCommandToolUi;
  say: Say;
  onChange: (next: SlashOptionDraft) => void;
  onRemove: () => void;
}) {
  const ids = {
    name: useId(),
    kind: useId(),
    desc: useId(),
    minVal: useId(),
    maxVal: useId(),
    minLen: useId(),
    maxLen: useId(),
  };

  const isGroup = node.kind === "subcommand_group";
  const isSub = node.kind === "subcommand";
  const supportsChoices =
    node.kind === "string" || node.kind === "integer" || node.kind === "number";
  const supportsNumericBounds = node.kind === "integer" || node.kind === "number";

  const availableKinds: SlashOptionNodeKind[] =
    depth === 0 && (isGroup || isSub)
      ? ["subcommand", "subcommand_group"]
      : depth === 1
        ? ["subcommand"]
        : VALUE_KINDS;

  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface-0/50 p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={ids.name} className={TOOL_LABEL}>
            {ui.optionNameLabel}
          </label>
          <input
            id={ids.name}
            type="text"
            value={node.name}
            spellCheck={false}
            autoCapitalize="none"
            onChange={(event) => onChange({ ...node, name: event.target.value })}
            className={cn(TOOL_INPUT, "font-mono")}
          />
        </div>
        <div>
          <label htmlFor={ids.kind} className={TOOL_LABEL}>
            {ui.optionTypeLabel}
          </label>
          <select
            id={ids.kind}
            value={node.kind}
            onChange={(event) => {
              const nextKind = event.target.value as SlashOptionNodeKind;
              onChange({
                ...node,
                kind: nextKind,
                options:
                  nextKind === "subcommand" || nextKind === "subcommand_group"
                    ? (node.options ?? [])
                    : undefined,
              });
            }}
            className={cn(SELECT_CLASS, "max-w-full")}
          >
            {availableKinds.map((kind) => (
              <option key={kind} value={kind}>
                {ui.optionTypes[kind]}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={ids.desc} className={TOOL_LABEL}>
            {ui.optionDescriptionLabel}
          </label>
          <input
            id={ids.desc}
            type="text"
            value={node.description}
            onChange={(event) => onChange({ ...node, description: event.target.value })}
            className={TOOL_INPUT}
          />
        </div>
      </div>

      {!isGroup && !isSub && (
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={node.required}
              onChange={(event) => onChange({ ...node, required: event.target.checked })}
              className="size-4 accent-[var(--spark)]"
            />
            {ui.requiredLabel}
          </label>
          {supportsChoices && (
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={node.autocomplete === true}
                onChange={(event) =>
                  onChange({ ...node, autocomplete: event.target.checked || undefined })
                }
                className="size-4 accent-[var(--spark)]"
              />
              {ui.autocompleteLabel}
            </label>
          )}
        </div>
      )}

      {supportsNumericBounds && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={ids.minVal} className={TOOL_LABEL}>
              {ui.minValueLabel}
            </label>
            <input
              id={ids.minVal}
              type="text"
              value={node.min_value ?? ""}
              onChange={(event) =>
                onChange({ ...node, min_value: event.target.value || undefined })
              }
              className={cn(TOOL_INPUT, "font-mono")}
            />
          </div>
          <div>
            <label htmlFor={ids.maxVal} className={TOOL_LABEL}>
              {ui.maxValueLabel}
            </label>
            <input
              id={ids.maxVal}
              type="text"
              value={node.max_value ?? ""}
              onChange={(event) =>
                onChange({ ...node, max_value: event.target.value || undefined })
              }
              className={cn(TOOL_INPUT, "font-mono")}
            />
          </div>
        </div>
      )}

      {node.kind === "string" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={ids.minLen} className={TOOL_LABEL}>
              {ui.minLengthLabel}
            </label>
            <input
              id={ids.minLen}
              type="text"
              inputMode="numeric"
              value={node.min_length ?? ""}
              onChange={(event) =>
                onChange({ ...node, min_length: event.target.value || undefined })
              }
              className={cn(TOOL_INPUT, "font-mono")}
            />
          </div>
          <div>
            <label htmlFor={ids.maxLen} className={TOOL_LABEL}>
              {ui.maxLengthLabel}
            </label>
            <input
              id={ids.maxLen}
              type="text"
              inputMode="numeric"
              value={node.max_length ?? ""}
              onChange={(event) =>
                onChange({ ...node, max_length: event.target.value || undefined })
              }
              className={cn(TOOL_INPUT, "font-mono")}
            />
          </div>
        </div>
      )}

      {node.kind === "channel" && (
        <fieldset>
          <legend className={TOOL_LABEL}>{ui.channelTypesLabel}</legend>
          <div className="flex flex-wrap gap-3">
            {DISCORD_CHANNEL_TYPE_CODES.map(({ code }) => (
              <label key={code} className="flex items-center gap-1.5 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={node.channel_types?.includes(code) ?? false}
                  onChange={(event) => {
                    const current = node.channel_types ?? [];
                    const next = event.target.checked
                      ? [...current, code]
                      : current.filter((item) => item !== code);
                    onChange({ ...node, channel_types: next.length > 0 ? next : undefined });
                  }}
                  className="size-4 accent-[var(--spark)]"
                />
                {ui.channelTypeNames[code]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {supportsChoices && (
        <div className="space-y-2 border-t border-line pt-3">
          <p className="text-xs font-semibold tracking-wide text-ink-faint uppercase">
            {ui.choicesLabel} ({node.choices?.length ?? 0}/{DISCORD_LIMITS.MAX_CHOICES})
          </p>
          {(node.choices ?? []).map((choice, cIndex) => (
            <div key={cIndex} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                type="text"
                aria-label={`${ui.choiceNameLabel} ${cIndex + 1}`}
                placeholder={ui.choiceNameLabel}
                value={choice.name}
                onChange={(event) =>
                  onChange({
                    ...node,
                    choices: (node.choices ?? []).map((item, i) =>
                      i === cIndex ? { ...item, name: event.target.value } : item,
                    ),
                  })
                }
                className={TOOL_INPUT}
              />
              <input
                type="text"
                aria-label={`${ui.choiceValueLabel} ${cIndex + 1}`}
                placeholder={ui.choiceValueLabel}
                value={choice.value}
                onChange={(event) =>
                  onChange({
                    ...node,
                    choices: (node.choices ?? []).map((item, i) =>
                      i === cIndex ? { ...item, value: event.target.value } : item,
                    ),
                  })
                }
                className={cn(TOOL_INPUT, "font-mono")}
              />
              <button
                type="button"
                aria-label={ui.removeChoice(cIndex + 1)}
                onClick={() =>
                  onChange({
                    ...node,
                    choices: (node.choices ?? []).filter((_, i) => i !== cIndex),
                  })
                }
                className={appButtonClass("ghost", "sm")}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </div>
          ))}
          {(node.choices?.length ?? 0) < DISCORD_LIMITS.MAX_CHOICES && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...node,
                  choices: [
                    ...(node.choices ?? []),
                    {
                      name: say("Choice {value}", "Choix {value}", {
                        value: (node.choices?.length ?? 0) + 1,
                      }),
                      value:
                        node.kind === "string"
                          ? `choice_${(node.choices?.length ?? 0) + 1}`
                          : String((node.choices?.length ?? 0) + 1),
                    },
                  ],
                })
              }
              className={appButtonClass("outline", "sm")}
            >
              <Plus aria-hidden="true" />
              {ui.addChoice}
            </button>
          )}
        </div>
      )}

      {(isGroup || isSub) && (
        <div className="space-y-3 border-t border-line pt-3">
          <p className="text-xs font-semibold tracking-wide text-ink-faint uppercase">
            {isGroup ? ui.subcommandsLabel : ui.optionsHeading} ({node.options?.length ?? 0}/
            {DISCORD_LIMITS.MAX_OPTIONS})
          </p>
          {(node.options ?? []).map((child, cIndex) => (
            <OptionNodeEditor
              key={cIndex}
              node={child}
              index={cIndex}
              depth={isGroup ? 1 : 2}
              ui={ui}
              say={say}
              onChange={(nextChild) =>
                onChange({
                  ...node,
                  options: (node.options ?? []).map((item, i) => (i === cIndex ? nextChild : item)),
                })
              }
              onRemove={() =>
                onChange({
                  ...node,
                  options: (node.options ?? []).filter((_, i) => i !== cIndex),
                })
              }
            />
          ))}
          {(node.options?.length ?? 0) < DISCORD_LIMITS.MAX_OPTIONS && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...node,
                  options: [
                    ...(node.options ?? []),
                    isGroup
                      ? {
                          name: `sub_${(node.options?.length ?? 0) + 1}`,
                          description: say("Subcommand", "Sous-commande"),
                          kind: "subcommand",
                          required: false,
                          options: [],
                        }
                      : {
                          name: `option_${(node.options?.length ?? 0) + 1}`,
                          description: say("Option description", "Description de l'option"),
                          kind: "string",
                          required: false,
                        },
                  ],
                })
              }
              className={appButtonClass("outline", "sm")}
            >
              <Plus aria-hidden="true" />
              {isGroup ? ui.addSubcommand : ui.addOption}
            </button>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <button type="button" onClick={onRemove} className={appButtonClass("ghost", "sm")}>
          <Trash2 aria-hidden="true" />
          {ui.removeNode(index + 1)}
        </button>
      </div>
    </div>
  );
}
