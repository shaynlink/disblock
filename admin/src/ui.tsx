import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CircleCheck,
  Info,
  OctagonAlert,
  Table2,
  X,
} from "lucide-react";
import { cn } from "./cn.ts";
import type { SortDirection } from "./types.ts";
import { useSay } from "./i18n.ts";

export type ButtonVariant = "default" | "outline" | "secondary" | "ghost" | "destructive";
export type ButtonSize = "default" | "sm" | "lg" | "icon";

const APP_BUTTON_BASE =
  "inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent text-[13px] leading-[18px] font-medium no-underline transition-[background-color,border-color,color,translate] duration-[120ms] ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

const APP_BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  default:
    "border-spark-edge bg-spark font-semibold text-on-spark shadow-base hover:bg-spark-hover",
  outline: "border-line-strong bg-surface-2 text-ink shadow-raise hover:bg-surface-3",
  secondary: "border-line-strong bg-surface-2 text-ink shadow-raise hover:bg-surface-3",
  ghost: "bg-transparent text-ink-muted hover:bg-surface-3 hover:text-ink",
  destructive: "border-danger bg-danger font-semibold text-on-danger hover:brightness-110",
};

const APP_BUTTON_SIZES: Record<ButtonSize, string> = {
  default: "h-[34px] px-3.5",
  sm: "h-7 gap-1.5 rounded-sm px-2.5 text-xs",
  lg: "h-10 px-[18px] text-sm",
  icon: "size-[34px] p-0",
};

export function Button({
  variant = "default",
  size = "default",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button
      type={type}
      className={cn(
        APP_BUTTON_BASE,
        APP_BUTTON_VARIANTS[variant],
        APP_BUTTON_SIZES[size],
        className,
      )}
      {...props}
    />
  );
}

export function Panel({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-lg border border-line bg-surface-1 text-ink",
        className,
      )}
      {...props}
    />
  );
}

export function PanelHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div className="min-w-0 flex-[1_1_240px]">
        <h2 className="text-sm leading-5 font-semibold text-ink">{title}</h2>
        {description && (
          <p className="mt-0.5 text-[13px] leading-[18px] text-ink-muted">{description}</p>
        )}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

export function PanelBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("p-5", className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "flex h-[34px] w-full min-w-0 rounded-md border border-line-control bg-surface-2 px-2.5 text-sm text-ink shadow-raise transition-colors outline-none placeholder:text-ink-muted hover:border-ink-muted focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:text-ink-faint aria-invalid:border-danger",
        className,
      )}
      {...props}
    />
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
  children?: ReactNode;
}) {
  const track = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={children ? undefined : label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-5 w-9 shrink-0 cursor-pointer rounded-full border p-0 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45",
        "after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:shadow-raise after:transition-[translate,background-color] after:duration-150",
        checked
          ? "border-spark-edge bg-spark after:translate-x-4 after:bg-on-spark"
          : "border-line-control bg-surface-3 after:bg-ink-muted",
      )}
    />
  );
  if (!children) {
    return track;
  }
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13px] leading-[18px] font-medium text-ink">
      {track}
      <span>{children}</span>
    </label>
  );
}

export type TagTone = "neutral" | "accent" | "warning" | "danger" | "info" | "outline";

const TAG_TONE: Record<TagTone, string> = {
  neutral: "bg-surface-3 text-ink-muted",
  accent: "bg-spark-soft text-spark-ink",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  outline: "bg-transparent text-ink-muted shadow-[inset_0_0_0_1px_var(--line-strong)]",
};

export function Tag({
  tone = "neutral",
  className,
  ...props
}: ComponentProps<"span"> & { tone?: TagTone }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-xs px-[7px] text-xs leading-4 font-medium whitespace-nowrap [&_svg]:size-3",
        TAG_TONE[tone],
        className,
      )}
      {...props}
    />
  );
}

export type NoticeTone = "info" | "warning" | "danger" | "positive";

const NOTICE_TONE: Record<NoticeTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: "bg-info-soft", icon: "text-info", Icon: Info },
  warning: { box: "bg-warning-soft", icon: "text-warning", Icon: AlertTriangle },
  danger: { box: "bg-danger-soft", icon: "text-danger", Icon: OctagonAlert },
  positive: { box: "bg-spark-soft", icon: "text-spark-ink", Icon: CircleCheck },
};

export function Notice({
  tone = "info",
  title,
  className,
  children,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const { box, icon, Icon } = NOTICE_TONE[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-lg px-3.5 py-3 text-[13px] leading-[18px] text-ink",
        box,
        className,
      )}
    >
      <Icon className={cn("mt-px size-4 shrink-0", icon)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && (
          <div className={cn("break-words", title ? "mt-0.5" : undefined)}>{children}</div>
        )}
      </div>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-6">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-2 text-[11px] leading-[14px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display text-[30px] leading-[34px] font-bold tracking-[-0.015em] text-ink">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-[60ch] text-[15px] leading-[22px] text-ink-muted">
            {description}
          </p>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "flex h-9 w-full rounded-md border border-line-control bg-surface-2 px-3 py-1 text-[13px] leading-[18px] text-ink transition-colors focus-visible:border-spark-edge",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "flex min-h-[84px] w-full rounded-md border border-line-control bg-surface-2 px-3 py-2 text-[13px] leading-[18px] text-ink transition-colors placeholder:text-ink-faint focus-visible:border-spark-edge",
        className,
      )}
      {...props}
    />
  );
}

export function MetricCard({
  label,
  value,
  hint,
  badge,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-line bg-surface-1 px-4 py-3.5 shadow-raise">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-ink-muted">{label}</p>
        {badge}
      </div>
      <p className="mt-1.5 font-display text-2xl leading-7 font-bold tracking-[-0.02em] text-ink tabular-nums">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-ink-faint">{hint}</p>}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  closeLabel,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  closeLabel?: string;
  children: ReactNode;
}) {
  const say = useSay();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const downOnBackdrop = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        downOnBackdrop.current = event.target === ref.current;
      }}
      onClick={(event) => {
        if (event.target === ref.current && downOnBackdrop.current) {
          onClose();
        }
        downOnBackdrop.current = false;
      }}
      className="admin-dialog m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface-1 p-0 text-ink shadow-float"
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display text-lg leading-6 font-semibold tracking-[-0.01em]"
            >
              {title}
            </h2>
            {description && <p className="mt-1 text-xs leading-5 text-ink-muted">{description}</p>}
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label={closeLabel ?? say("Close", "Fermer")}
          >
            <X />
          </Button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}

export interface SortableColumn<T, K extends string> {
  key: K;
  label: string;
  sortable?: boolean;
  align?: "left" | "right";
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
}

export function SortableTable<T, K extends string>({
  caption,
  columns,
  rows,
  rowKey,
  sortKey,
  sortDir,
  onSort,
  sortAnnounce,
  empty,
}: {
  caption: string;
  columns: ReadonlyArray<SortableColumn<T, K>>;
  rows: readonly T[];
  rowKey: (row: T) => string;
  sortKey: K;
  sortDir: SortDirection;
  onSort: (key: K) => void;
  sortAnnounce: (label: string, dir: SortDirection) => string;
  empty?: ReactNode;
}) {
  const activeCol = columns.find((col) => col.key === sortKey);
  if (rows.length === 0 && empty) {
    return <>{empty}</>;
  }

  return (
    <>
      <div role="status" aria-live="polite" className="visually-hidden">
        {activeCol ? sortAnnounce(activeCol.label, sortDir) : ""}
      </div>
      <div tabIndex={0} role="region" aria-label={caption} className="overflow-x-auto">
        <table className="w-full text-left text-[13px] leading-[18px]">
          <caption className="sr-only">{caption}</caption>
          <thead className="text-xs text-ink-muted">
            <tr>
              {columns.map((col) => {
                const isSorted = col.key === sortKey;
                const alignRight = col.align === "right";
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={
                      col.sortable === false
                        ? undefined
                        : isSorted
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                    }
                    className={cn(
                      "px-2 py-2 font-medium whitespace-nowrap first:pl-0 last:pr-0",
                      alignRight && "text-right",
                    )}
                  >
                    {col.sortable === false ? (
                      col.label
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSort(col.key)}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left font-medium transition-colors hover:text-ink",
                          isSorted && "text-ink",
                        )}
                      >
                        <span>{col.label}</span>
                        {isSorted ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="size-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="size-3.5" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="size-3 opacity-50" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-t border-line align-middle">
                {columns.map((col, idx) =>
                  idx === 0 ? (
                    <th key={col.key} scope="row" className="py-2.5 pr-2 font-medium">
                      {col.render(row)}
                    </th>
                  ) : (
                    <td
                      key={col.key}
                      className={cn(
                        "px-2 py-2.5 last:pr-0",
                        col.align === "right" && "text-right tabular-nums",
                      )}
                    >
                      {col.render(row)}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function SimpleSvgChart({
  title,
  summary,
  points,
  valueLabel,
  secondaryLabel,
  tableLabel,
  formatValue = (v) => String(v),
}: {
  title: string;
  summary: string;
  points: ReadonlyArray<{ label: string; value: number; secondary?: number }>;
  valueLabel: string;
  secondaryLabel?: string;
  tableLabel: string;
  formatValue?: (value: number) => string;
}) {
  const say = useSay();
  const [showTable, setShowTable] = useState(false);
  const width = 560;
  const height = 132;
  const padX = 8;
  const padY = 12;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const maxVal = Math.max(1, ...points.map((p) => p.value));
  const stepX = points.length > 1 ? innerW / (points.length - 1) : innerW;

  const coords = points.map((p, idx) => {
    const x = padX + (points.length > 1 ? idx * stepX : innerW / 2);
    const y = padY + innerH - (p.value / maxVal) * innerH;
    return { x, y, ...p };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L${coords[coords.length - 1]!.x.toFixed(1)},${(padY + innerH).toFixed(1)} L${coords[0]!.x.toFixed(1)},${(padY + innerH).toFixed(1)} Z`
      : "";

  return (
    <figure className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-xs font-medium text-ink-muted">{summary}</figcaption>
        <Button variant="ghost" size="sm" onClick={() => setShowTable((prev) => !prev)}>
          <Table2 />
          {tableLabel}
        </Button>
      </div>
      {points.length > 0 && (
        <svg
          role="img"
          aria-label={`${title}: ${summary}`}
          viewBox={`0 0 ${width} ${height}`}
          className="h-32 w-full overflow-visible rounded-md border border-line bg-surface-0 p-1"
        >
          <path d={areaPath} fill="var(--spark-soft)" />
          <path d={linePath} fill="none" stroke="var(--spark-ink)" strokeWidth="2.2" />
          {coords.map((pt) => (
            <circle key={pt.label} cx={pt.x} cy={pt.y} r="3" fill="var(--spark-ink)">
              <title>{`${pt.label}: ${formatValue(pt.value)}`}</title>
            </circle>
          ))}
        </svg>
      )}
      {showTable && points.length > 0 && (
        <div tabIndex={0} role="region" aria-label={title} className="max-h-48 overflow-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{title}</caption>
            <thead className="text-ink-muted">
              <tr>
                <th scope="col" className="py-1 font-medium">
                  {say("Date", "Date")}
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  {valueLabel}
                </th>
                {secondaryLabel && (
                  <th scope="col" className="py-1 text-right font-medium">
                    {secondaryLabel}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {points.map((pt) => (
                <tr key={pt.label} className="border-t border-line">
                  <td className="py-1 font-mono">{pt.label}</td>
                  <td className="py-1 text-right tabular-nums">{formatValue(pt.value)}</td>
                  {secondaryLabel && (
                    <td className="py-1 text-right tabular-nums">
                      {pt.secondary != null ? formatValue(pt.secondary) : "—"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: ReactNode; title?: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex gap-0.5 rounded-md border border-line bg-surface-0 p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={cn(
            "inline-flex h-6 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2.5 text-xs leading-4 font-medium transition-colors [&_svg]:size-3.5",
            value === option.value
              ? "bg-surface-3 text-ink shadow-raise"
              : "text-ink-muted hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
