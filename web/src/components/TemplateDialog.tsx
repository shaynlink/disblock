import { useId, useMemo, useState } from "react";
import { AlertTriangle, Check, Layers, Lock, Plus, Replace, Sparkles } from "lucide-react";
import type { TemplateId } from "../blocks/templateCatalog.ts";
import { botTemplates, type BotTemplate } from "../blocks/templates.ts";
import type { BotIntents, BotResources } from "../types.ts";
import { SELECT_CLASS } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { Button, Dialog, Input } from "./ui.tsx";
import { Tag } from "./Tag.tsx";

/** Discord's own names for the privileged intents, as its developer portal shows them. */
const INTENT_LABELS: Record<"members" | "message_content", string> = {
  members: "Server Members Intent",
  message_content: "Message Content Intent",
};

function initialValues(template: BotTemplate): Record<string, string> {
  const next: Record<string, string> = {};
  for (const field of template.fields) {
    next[field.key] = field.defaultValue ?? "";
  }
  return next;
}

export function TemplateDialog({
  open,
  onClose,
  onApply,
  hasCustomBlocks,
  intents,
  resources,
  paidTemplatesAllowed = true,
  onUpgrade,
  initialTemplate,
}: {
  open: boolean;
  onClose: () => void;
  onApply: (
    template: BotTemplate,
    values: Record<string, string>,
    mode: "append" | "replace",
  ) => void;
  hasCustomBlocks: boolean;
  intents: BotIntents | null;
  resources: BotResources | null;
  /** The bot can save paid templates: its plan has events, or it is within its gateway grace. */
  paidTemplatesAllowed?: boolean;
  onUpgrade?: () => void;
  /** The template to show first; otherwise the first one the bot can save. */
  initialTemplate?: TemplateId;
}) {
  const { copy, locale } = useI18n();
  const templates = useMemo(() => botTemplates(locale), [locale]);
  const templateById = (id: TemplateId): BotTemplate =>
    templates.find((template) => template.id === id) ?? templates[0]!;
  const text = copy.templates;
  const locked = (template: BotTemplate) => template.plan === "paid" && !paidTemplatesAllowed;
  const [selectedId, setSelectedId] = useState<TemplateId>(
    () => initialTemplate ?? templates.find((template) => !locked(template))?.id ?? "welcome",
  );
  const [valuesByTemplate, setValuesByTemplate] = useState<
    Record<TemplateId, Record<string, string>>
  >(
    () =>
      Object.fromEntries(
        templates.map((template) => [template.id, initialValues(template)]),
      ) as Record<TemplateId, Record<string, string>>,
  );
  const [confirmingReplace, setConfirmingReplace] = useState(false);
  const idPrefix = useId();
  const replaceWarningId = useId();

  const close = () => {
    setConfirmingReplace(false);
    onClose();
  };

  const selected = templateById(selectedId);
  const values = valuesByTemplate[selected.id];
  const selectedLocked = locked(selected);
  const freeVariant = selected.freeVariant ? templateById(selected.freeVariant) : null;
  const select = (id: TemplateId) => {
    setSelectedId(id);
    setConfirmingReplace(false);
  };
  const planTag = (template: BotTemplate) =>
    template.plan === "free" ? (
      <Tag tone="outline">{text.freeBadge}</Tag>
    ) : (
      <Tag tone="accent" title={copy.plans.paidBlockHint}>
        {copy.plans.paidBadge}
      </Tag>
    );

  const updateField = (key: string, value: string) => {
    setValuesByTemplate((current) => ({
      ...current,
      [selected.id]: {
        ...current[selected.id],
        [key]: value,
      },
    }));
  };

  const missingIntents = intents ? selected.intents.filter((intent) => !intents[intent]) : [];

  const apply = (mode: "append" | "replace") => {
    onApply(selected, values, mode);
    close();
  };

  return (
    <Dialog open={open} onClose={close} size="xl" title={text.title} description={text.description}>
      <div className="grid gap-6 md:grid-cols-[240px_1fr]">
        <ul className="space-y-1.5" aria-label={text.listLabel}>
          {templates.map((template) => {
            const active = template.id === selected.id;
            return (
              <li key={template.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => select(template.id)}
                  className={`flex w-full cursor-pointer flex-col items-start gap-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
                    active
                      ? "border-line-strong bg-surface-3 text-ink shadow-raise"
                      : "border-transparent hover:bg-surface-3"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{template.name}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {locked(template) && (
                        <Lock className="size-3.5 text-ink-muted" aria-hidden="true" />
                      )}
                      {planTag(template)}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {template.category}
                    {template.intents.length > 0 &&
                      ` · ${text.needsIntents(
                        template.intents.map((intent) => INTENT_LABELS[intent]).join(", "),
                      )}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-col justify-between gap-5 rounded-lg border bg-surface-1 p-5">
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-semibold">{selected.name}</h2>
                <Tag>{selected.category}</Tag>
                {planTag(selected)}
              </div>
              <p className="mt-1.5 text-sm text-muted-foreground">{selected.summary}</p>
            </div>

            <ul className="space-y-1.5 text-sm">
              {selected.highlights.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="size-4 shrink-0 text-spark-ink" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            {selectedLocked && (
              <div className="space-y-3 rounded-lg border bg-surface-2 px-3 py-3 text-xs">
                <div className="flex items-start gap-2">
                  <Lock className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                  <div>
                    <p className="font-medium text-ink">{text.paidTitle}</p>
                    <p className="mt-0.5 text-ink-muted">{text.paidBody}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {freeVariant && (
                    <Button size="sm" onClick={() => select(freeVariant.id)}>
                      <Sparkles />
                      {text.useFreeVersion(freeVariant.name)}
                    </Button>
                  )}
                  {onUpgrade && (
                    <Button size="sm" variant="outline" onClick={onUpgrade}>
                      {copy.plans.upgradeBot}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {selected.intents.length > 0 && (
              <div
                className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                  missingIntents.length > 0
                    ? "bg-warning-soft text-ink"
                    : "bg-surface-1 text-ink-muted"
                }`}
              >
                <AlertTriangle
                  className={`mt-0.5 size-4 shrink-0 ${
                    missingIntents.length > 0 ? "text-warning" : "text-muted-foreground"
                  }`}
                  aria-hidden="true"
                />
                <p>
                  {missingIntents.length > 0
                    ? text.intentsDisabled(
                        missingIntents.map((intent) => INTENT_LABELS[intent]).join(", "),
                      )
                    : text.intentsRequired(
                        selected.intents.map((intent) => INTENT_LABELS[intent]).join(", "),
                      )}
                </p>
              </div>
            )}

            <div className="space-y-3 border-t pt-4">
              <div>
                <h3 className="text-sm font-medium">{text.quickSetup}</h3>
                <p className="text-xs text-muted-foreground">{text.quickSetupHint}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {selected.fields.map((field) => {
                  const inputId = `${idPrefix}-${selected.id}-${field.key}`;
                  const hintId = `${inputId}-hint`;
                  const hasPicker =
                    field.kind &&
                    resources &&
                    resources.guilds.some((guild) =>
                      field.kind === "channel" ? guild.channels.length > 0 : guild.roles.length > 0,
                    );
                  return (
                    <div key={field.key} className="grid gap-1">
                      <label htmlFor={inputId} className="text-xs font-medium text-foreground">
                        {field.label}
                      </label>
                      {hasPicker && (
                        <select
                          aria-label={text.pick(field.label)}
                          value={values[field.key] ?? ""}
                          onChange={(event) => {
                            if (event.target.value) {
                              updateField(field.key, event.target.value);
                            }
                          }}
                          className={SELECT_CLASS}
                        >
                          <option value="">
                            {field.kind === "channel" ? text.chooseChannel : text.chooseRole}
                          </option>
                          {resources.guilds.map((guild) => {
                            const items = field.kind === "channel" ? guild.channels : guild.roles;
                            if (items.length === 0) {
                              return null;
                            }
                            return (
                              <optgroup key={guild.id} label={guild.name}>
                                {items.map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {field.kind === "channel" ? `#${item.name}` : `@${item.name}`}
                                  </option>
                                ))}
                              </optgroup>
                            );
                          })}
                        </select>
                      )}
                      <Input
                        id={inputId}
                        value={values[field.key] ?? ""}
                        onChange={(event) => updateField(field.key, event.target.value)}
                        placeholder={field.placeholder}
                        aria-describedby={hintId}
                      />
                      <p id={hintId} className="text-xs text-muted-foreground">
                        {field.hint}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t pt-4">
            <p
              id={replaceWarningId}
              className={
                confirmingReplace
                  ? "text-xs font-medium text-destructive"
                  : "invisible text-xs font-medium text-destructive"
              }
              aria-hidden={!confirmingReplace}
            >
              {text.replaceWarning}
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {confirmingReplace ? (
                <>
                  <Button
                    variant="destructive"
                    onClick={() => apply("replace")}
                    aria-describedby={replaceWarningId}
                  >
                    <Replace />
                    {text.confirmReplace}
                  </Button>
                  <Button variant="outline" onClick={() => setConfirmingReplace(false)} autoFocus>
                    {text.cancel}
                  </Button>
                </>
              ) : hasCustomBlocks ? (
                <>
                  <Button
                    variant="outline"
                    disabled={selectedLocked}
                    onClick={() => setConfirmingReplace(true)}
                  >
                    <Replace />
                    {text.replaceCurrent}
                  </Button>
                  <Button disabled={selectedLocked} onClick={() => apply("append")}>
                    <Plus />
                    {text.addToWorkspace}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="outline"
                    disabled={selectedLocked}
                    onClick={() => apply("append")}
                  >
                    <Plus />
                    {text.addBelowStarter}
                  </Button>
                  <Button disabled={selectedLocked} onClick={() => apply("replace")}>
                    <Layers />
                    {text.useTemplate}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
