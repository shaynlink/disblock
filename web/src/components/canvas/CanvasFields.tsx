import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useId,
  useRef,
  useState,
} from "react";
import { Sigma } from "lucide-react";
import type { CanvasArg, Measure, Paint } from "../../canvas/canvas.ts";
import { isColor } from "../../canvas/canvas.ts";
import { type CanvasCopy, formulaProblemText } from "../../canvas/copy.ts";
import {
  evaluateOr0,
  formulaProblem,
  renderTemplate,
  templatePieces,
  valueText,
} from "../../canvas/formula.ts";
import type { ArgValues } from "../../canvas/resolve.ts";
import { cn } from "../../lib/styles.ts";

/** What every field of the inspector needs to know of the canvas. */
export interface FieldContext {
  copy: CanvasCopy;
  args: readonly CanvasArg[];
  /** The values the canvas is drawn with. */
  values: ArgValues;
}

export const LABEL = "text-[11px] leading-4 font-medium text-ink-muted";
export const FIELD =
  "h-7 rounded-md border border-line-control bg-surface-2 px-2 text-xs text-ink shadow-raise outline-none transition-colors hover:border-ink-muted focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus aria-invalid:border-danger";

/** A text field for the panels around the canvas, which are narrower than the app's pages. */
export function CompactInput({
  isCode = false,
  className = "w-full",
  ...props
}: ComponentProps<"input"> & { isCode?: boolean }) {
  return (
    <input
      className={cn(FIELD, "min-w-0 placeholder:text-ink-faint", isCode && "font-mono", className)}
      {...props}
    />
  );
}

export function Section({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="space-y-2.5 border-b border-line px-4 py-3.5 last:border-b-0">
      <div className="flex min-h-5 items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Argument names to insert, shown while the field they go in is used. */
function ArgChips({
  args,
  input,
  copy,
  wrap,
  onChange,
}: {
  args: readonly CanvasArg[];
  input: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  copy: CanvasCopy;
  /** How an argument is written in the field. */
  wrap: (name: string) => string;
  onChange: (text: string) => void;
}) {
  if (args.length === 0) {
    return null;
  }
  return (
    <div
      role="group"
      aria-label={copy.insertArg}
      className="mt-1 hidden flex-wrap gap-1 group-focus-within/field:flex"
    >
      {args.map((arg) => (
        <button
          key={arg.id}
          type="button"
          className="cursor-pointer rounded-xs bg-surface-3 px-1.5 py-0.5 font-mono text-[11px] leading-4 text-ink-muted hover:text-ink"
          // Keeps the caret where the argument goes.
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            const field = input.current;
            if (field) {
              const start = field.selectionStart ?? field.value.length;
              const end = field.selectionEnd ?? start;
              field.setRangeText(wrap(arg.name), start, end, "end");
              onChange(field.value);
              field.focus();
            }
          }}
        >
          {arg.name}
        </button>
      ))}
    </div>
  );
}

function FieldError({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="mt-1 text-[11px] leading-4 text-danger">
      {children}
    </p>
  ) : null;
}

/** A whole number. What is being typed stays as typed until the field is left. */
export function NumberInput({
  value,
  min,
  max,
  isLazy = false,
  onChange,
  ...props
}: {
  value: number;
  min?: number;
  max?: number;
  /** Waits for the field to be left, or for Enter, to change the value. */
  isLazy?: boolean;
  onChange: (value: number) => void;
  id?: string;
  "aria-label"?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string) => {
    const number = text.trim() === "" ? Number.NaN : Math.round(Number(text));
    if (number >= (min ?? -Infinity) && number <= (max ?? Infinity) && number !== value) {
      onChange(number);
    }
  };
  const leave = () => {
    if (isLazy && draft !== null) {
      commit(draft);
    }
    setDraft(null);
  };
  return (
    <CompactInput
      {...props}
      type="number"
      step={1}
      min={min}
      max={max}
      value={draft ?? value}
      onChange={(event) => {
        setDraft(event.target.value);
        if (!isLazy) {
          commit(event.target.value);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          leave();
        }
      }}
      onBlur={leave}
    />
  );
}

/** A number, or the formula that gives it. */
export function MeasureField({
  label,
  value,
  min,
  max,
  context: { copy, args, values },
  onChange,
}: {
  label: string;
  value: Measure;
  min?: number;
  max?: number;
  context: FieldContext;
  onChange: (value: Measure) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const isFormula = typeof value === "string";
  const problem = isFormula ? formulaProblem(value, new Set(values.keys())) : null;
  const result = isFormula && !problem ? valueText(evaluateOr0(value, values)) : "";
  return (
    <div className={cn("group/field min-w-0", isFormula && "col-span-2")}>
      <label htmlFor={id} className={LABEL}>
        {isFormula ? copy.formulaFor(label) : label}
      </label>
      <div className="mt-0.5 flex items-center gap-1">
        {isFormula ? (
          <CompactInput
            id={id}
            ref={input}
            value={value}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={problem !== null}
            isCode
            onChange={(event) => onChange(event.target.value)}
          />
        ) : (
          <NumberInput id={id} value={value} min={min} max={max} onChange={onChange} />
        )}
        <button
          type="button"
          aria-pressed={isFormula}
          aria-label={`${label}: ${isFormula ? copy.useNumber : copy.useFormula}`}
          title={isFormula ? copy.useNumber : copy.useFormula}
          className={cn(
            "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm",
            isFormula
              ? "bg-spark-soft text-spark-ink"
              : "text-ink-faint hover:bg-surface-3 hover:text-ink",
          )}
          onClick={() => onChange(isFormula ? Math.round(Number(result) || 0) : String(value))}
        >
          <Sigma aria-hidden="true" className="size-3.5" />
        </button>
      </div>
      {isFormula && (
        <>
          <ArgChips
            args={args}
            input={input}
            copy={copy}
            wrap={(name) => name}
            onChange={onChange}
          />
          {problem ? (
            <FieldError>{formulaProblemText(problem, copy)}</FieldError>
          ) : (
            <p className="mt-1 font-mono text-[11px] leading-4 text-ink-muted">
              {copy.result(result)}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** A formula that says yes or no. */
export function ConditionField({
  value,
  context: { copy, args, values },
  onChange,
}: {
  value: string;
  context: FieldContext;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const problem = formulaProblem(value, new Set(values.keys()));
  return (
    <div className="group/field">
      <label htmlFor={id} className="sr-only">
        {copy.visibilityLabel}
      </label>
      <CompactInput
        id={id}
        ref={input}
        value={value}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={problem !== null}
        isCode
        onChange={(event) => onChange(event.target.value)}
      />
      <ArgChips args={args} input={input} copy={copy} wrap={(name) => name} onChange={onChange} />
      {problem ? (
        <FieldError>{formulaProblemText(problem, copy)}</FieldError>
      ) : (
        <p className="mt-1 text-[11px] leading-4 text-ink-muted">{copy.visibilityHint}</p>
      )}
    </div>
  );
}

/** The first problem of the formulas a template holds. */
function templateProblem(template: string, { values, copy }: FieldContext): string | null {
  const names = new Set(values.keys());
  for (const { kind, value } of templatePieces(template)) {
    const problem = kind === "formula" ? formulaProblem(value, names) : null;
    if (problem) {
      return copy.elementProblems.formula(value, formulaProblemText(problem, copy));
    }
  }
  return null;
}

/** A text with `{formulas}`. */
export function TemplateField({
  id,
  label,
  value,
  hint,
  multiline = false,
  args,
  problem = null,
  context,
  onChange,
}: {
  id?: string;
  label: string;
  value: string;
  hint?: string;
  multiline?: boolean;
  /** Those to offer; all of them otherwise. */
  args?: readonly CanvasArg[];
  problem?: string | null;
  context: FieldContext;
  onChange: (value: string) => void;
}) {
  const ownId = useId();
  const input = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const setInput = (field: HTMLInputElement | HTMLTextAreaElement | null) => {
    input.current = field;
  };
  const error = templateProblem(value, context) ?? problem;
  const props = {
    id: id ?? ownId,
    ref: setInput,
    value,
    "aria-invalid": error !== null,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <div className="group/field">
      <label htmlFor={id ?? ownId} className={LABEL}>
        {label}
      </label>
      {multiline ? (
        <textarea
          {...props}
          rows={3}
          className="mt-0.5 block w-full resize-y rounded-md border border-line-control bg-surface-2 px-2 py-1.5 text-[13px] leading-[18px] text-ink shadow-raise outline-none hover:border-ink-muted focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus aria-invalid:border-danger"
        />
      ) : (
        <CompactInput {...props} spellCheck={false} className="mt-0.5 w-full" />
      )}
      <ArgChips
        args={args ?? context.args}
        input={input}
        copy={context.copy}
        wrap={(name) => `{${name}}`}
        onChange={onChange}
      />
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        hint && <p className="mt-1 text-[11px] leading-4 text-ink-muted">{hint}</p>
      )}
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Readonly<Record<T, string>>;
  onChange: (value: T) => void;
}) {
  const id = useId();
  const entries = Object.entries(options) as [T, string][];
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        className={cn(FIELD, "mt-0.5 w-full cursor-pointer")}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {entries.map(([option, name]) => (
          <option key={option} value={option}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A colour: picked, typed with its transparency, or given by an argument. */
export function ColorField({
  label,
  value,
  context,
  onChange,
}: {
  label: string;
  value: string;
  context: FieldContext;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const { copy } = context;
  const isFixed = isColor(value);
  const shown = renderTemplate(value, context.values);
  const alpha = isFixed && value.length === 9 ? Number.parseInt(value.slice(7), 16) : 255;
  const problem = isFixed || value.includes("{") ? null : copy.elementProblems.color(value);
  return (
    <div className="flex items-start gap-1.5">
      <input
        type="color"
        aria-label={label}
        value={isColor(shown) ? shown.slice(0, 7) : "#5865f2"}
        className="mt-[18px] size-7 shrink-0 cursor-pointer rounded-sm border border-line-control bg-surface-2 p-0.5"
        onChange={(event) =>
          onChange(event.target.value.toUpperCase() + (isFixed ? value.slice(7) : ""))
        }
      />
      <div className="min-w-0 flex-1">
        <TemplateField
          id={id}
          label={label}
          value={value}
          args={context.args.filter(({ kind }) => kind === "color")}
          problem={problem}
          context={context}
          onChange={onChange}
        />
      </div>
      {isFixed && (
        <div className="w-16 shrink-0">
          <label htmlFor={`${id}-alpha`} className={LABEL} title={copy.transparency}>
            %
          </label>
          <NumberInput
            id={`${id}-alpha`}
            aria-label={copy.transparency}
            value={Math.round((alpha / 255) * 100)}
            min={0}
            max={100}
            className="mt-0.5 w-full"
            onChange={(percent) => {
              const hex = Math.round((percent / 100) * 255)
                .toString(16)
                .padStart(2, "0")
                .toUpperCase();
              onChange(value.slice(0, 7) + (hex === "FF" ? "" : hex));
            }}
          />
        </div>
      )}
    </div>
  );
}

/** The same colours, spread another way. */
function repaint(paint: Paint | null, type: Paint["type"]): Paint {
  const from = paint ? (paint.type === "solid" ? paint.color : paint.from) : "#5865F2";
  const to = paint && paint.type !== "solid" ? paint.to : "#EB459E";
  switch (type) {
    case "solid":
      return { type, color: from };
    case "linear":
      return { type, from, to, angle: paint?.type === "linear" ? paint.angle : 0 };
    case "radial":
      return { type, from, to };
  }
}

export function PaintField({
  label,
  paint,
  context,
  onChange,
}: {
  label: string;
  paint: Paint | null;
  context: FieldContext;
  onChange: (paint: Paint | null) => void;
}) {
  const { copy } = context;
  return (
    <div className="space-y-2">
      <SelectField
        label={label}
        value={paint?.type ?? "none"}
        options={copy.paints}
        onChange={(type) => onChange(type === "none" ? null : repaint(paint, type))}
      />
      {paint?.type === "solid" && (
        <ColorField
          label={copy.color}
          value={paint.color}
          context={context}
          onChange={(color) => onChange({ ...paint, color })}
        />
      )}
      {paint && paint.type !== "solid" && (
        <>
          <ColorField
            label={copy.colorFrom}
            value={paint.from}
            context={context}
            onChange={(from) => onChange({ ...paint, from })}
          />
          <ColorField
            label={copy.colorTo}
            value={paint.to}
            context={context}
            onChange={(to) => onChange({ ...paint, to })}
          />
        </>
      )}
      {paint?.type === "linear" && (
        <MeasureField
          label={copy.angle}
          value={paint.angle}
          context={context}
          onChange={(angle) => onChange({ ...paint, angle })}
        />
      )}
    </div>
  );
}
