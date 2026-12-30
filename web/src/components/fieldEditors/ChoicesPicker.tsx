import { Plus, X } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useId, useState } from "react";
import { FIELD_CHOICES, fileTypeOf, splitChoices } from "../../blocks/choicesField.ts";
import type { ChoicesSession } from "../../blocks/fieldSessions.ts";
import { DISCORD_LIMITS } from "../../discord/discordLimits.ts";
import { cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { Button, Input } from "../ui.tsx";
import { pairText } from "../../i18n/catalog.ts";

/** Ticks the values of a predefined list. File types can also be typed. */
export function ChoicesPicker({ session }: { session: ChoicesSession }) {
  const { copy, locale } = useI18n();
  const { list } = session;
  const text = copy.editor.fields.choices;
  const choices = FIELD_CHOICES[list];
  const errorId = useId();
  const [values, setValues] = useState(() => splitChoices(String(session.field.getValue() ?? "")));
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState(false);
  const full = list === "fileTypes" && values.length >= DISCORD_LIMITS.MAX_ATTACHMENT_FILE_TYPES;
  const custom = values.filter((value) => !choices.some((choice) => choice.value === value));

  const change = (next: string[]) => {
    setValues(next);
    session.change(next);
  };
  const toggle = (value: string) =>
    change(values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const value = fileTypeOf(typed);
    setInvalid(value === null);
    if (value !== null) {
      setTyped("");
      if (!values.includes(value)) {
        change([...values, value]);
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // The canvas has shortcuts of its own.
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      session.close();
    }
  };

  return (
    <div className="w-72 max-w-[82vw] p-1 font-sans text-ink" onKeyDown={onKeyDown}>
      <p className="px-1.5 pb-1.5 text-xs text-ink-muted">{text.hint[list]}</p>
      <div
        role="group"
        aria-label={text.title[list]}
        className="max-h-60 overflow-y-auto overscroll-contain"
      >
        {choices.map(({ value, label, detail }) => {
          const checked = values.includes(value);
          return (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 text-[13px] hover:bg-surface-3 has-disabled:cursor-not-allowed has-disabled:opacity-50"
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={full && !checked}
                onChange={() => toggle(value)}
                className="size-3.5 shrink-0 accent-[var(--spark)]"
              />
              <span className="shrink-0">{pairText(label, locale)}</span>
              {detail && (
                <span
                  title={detail}
                  className="ml-auto truncate font-mono text-[11px] text-ink-faint"
                >
                  {detail}
                </span>
              )}
            </label>
          );
        })}
      </div>

      {custom.length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-1 px-1.5">
          {custom.map((value) => (
            <li
              key={value}
              className="inline-flex items-center gap-1 rounded-sm bg-surface-3 py-0.5 pr-0.5 pl-1.5 font-mono text-xs"
            >
              {value}
              <button
                type="button"
                aria-label={text.remove(value)}
                onClick={() => toggle(value)}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-xs text-ink-muted hover:text-ink"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {list === "fileTypes" && (
        <form onSubmit={add} className="mt-1.5 border-t border-line px-1.5 pt-2">
          <div className="flex gap-1.5">
            <Input
              value={typed}
              disabled={full}
              aria-label={text.custom}
              aria-invalid={invalid}
              aria-describedby={invalid || full ? errorId : undefined}
              placeholder={text.custom}
              onChange={(event) => {
                setTyped(event.target.value);
                setInvalid(false);
              }}
              className={"h-8 min-w-0 flex-1 text-xs"}
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={full || typed.trim() === ""}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {text.add}
            </Button>
          </div>
          {(invalid || full) && (
            <p
              id={errorId}
              role="status"
              className={cn("mt-1.5 text-xs", invalid ? "text-danger" : "text-ink-muted")}
            >
              {invalid ? text.invalid : text.full(DISCORD_LIMITS.MAX_ATTACHMENT_FILE_TYPES)}
            </p>
          )}
        </form>
      )}

      <div className="mt-2 flex justify-end px-1.5">
        <Button size="sm" onClick={session.close}>
          {copy.editor.variables.done}
        </Button>
      </div>
    </div>
  );
}
