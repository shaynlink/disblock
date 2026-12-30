import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CircleCheck,
  Copy,
  Globe,
  Info,
  OctagonAlert,
  X,
} from "lucide-react";
import { NavLink } from "react-router";
import { LOCALE_META, type Locale, SUPPORTED_LOCALES, isLocale } from "../i18n/locales.ts";
import { savedText } from "../lib/say.ts";
import { type ButtonSize, type ButtonVariant, appButtonClass, cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import type { Bot, BotStatus } from "../types.ts";

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={appButtonClass(variant, size, className)} {...props} />;
}

/** A bordered `surface-1` container: the app's card. */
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
  flush = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** No divider under the header, for panels whose body continues the header. */
  flush?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-4 px-5 py-4",
        flush ? "pb-0" : "border-b border-line",
      )}
    >
      <div className="min-w-0 flex-[1_1_240px]">
        <h3 className="text-sm leading-5 font-semibold text-ink">{title}</h3>
        {description && (
          <p className="mt-0.5 text-[13px] leading-[18px] text-ink-muted">{description}</p>
        )}
      </div>
      {action && <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div>}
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
  /** Accessible name; also the visible text when no `children` are given. */
  label: string;
  /** Visible label next to the track. */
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

const STATUS_MARK: Record<BotStatus, string> = {
  online: "size-2 rounded-full bg-status-online",
  starting: "size-2 rounded-full border-2 border-status-starting motion-safe:animate-pulse",
  stopped: "size-2 rounded-full border-[1.5px] border-status-stopped",
  error: "size-[7px] rotate-45 rounded-[1px] bg-status-error",
};

const STATUS_TEXT: Record<BotStatus, string> = {
  online: "text-ink",
  starting: "text-ink-muted",
  stopped: "text-ink-muted",
  error: "text-danger",
};

/** Bot status: the mark's shape differs per state, so it never relies on colour alone. */
export function StatusBadge({
  bot,
}: {
  bot: Pick<Bot, "status" | "status_detail" | "status_detail_fr" | "token_rejected">;
}) {
  const { locale, copy } = useI18n();
  const status = bot.token_rejected ? "error" : bot.status;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs leading-4 font-medium",
        STATUS_TEXT[status],
      )}
      title={
        (bot.token_rejected
          ? copy.tokenRejected.title
          : savedText(bot.status_detail, bot.status_detail_fr, locale)) ?? undefined
      }
    >
      <span className={cn("shrink-0", STATUS_MARK[status])} aria-hidden="true" />
      {bot.token_rejected ? copy.tokenRejected.status : copy.status[status]}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-xs bg-surface-2 px-[5px] font-mono text-[11px] leading-4 font-medium text-ink-muted shadow-[inset_0_0_0_1px_var(--line-strong),inset_0_-1px_0_var(--line-strong)]">
      {children}
    </kbd>
  );
}

/** Bots are rounded squares, people are circles. */
export function Avatar({
  src,
  kind,
  size = 32,
  className,
}: {
  src: string;
  kind: "bot" | "user";
  size?: number;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn(
        "shrink-0 bg-surface-3 object-cover",
        kind === "bot" ? "rounded-md" : "rounded-full",
        className,
      )}
    />
  );
}

const STAT_TONE = {
  default: "text-ink",
  positive: "text-spark-ink",
  warning: "text-warning",
  danger: "text-danger",
} as const;

/** One figure: overline label, display-font value. Lay several out in a `StatGrid`. */
export function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: keyof typeof STAT_TONE;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 bg-surface-1 px-5 py-4">
      <span className="text-[11px] leading-[14px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
        {label}
      </span>
      <span
        className={cn(
          "font-display text-[28px] leading-8 font-[650] tracking-[-0.02em] tabular-nums",
          STAT_TONE[tone],
        )}
      >
        {value}
        {hint && (
          <span className="ml-1.5 font-sans text-xs font-normal text-ink-muted">{hint}</span>
        )}
      </span>
    </div>
  );
}

/** Stats separated by 1px `line` rules; give it the grid columns. */
export function StatGrid({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("grid gap-px bg-line", className)}>{children}</div>;
}

export type NoticeTone = "info" | "warning" | "danger" | "positive";

const NOTICE_TONE: Record<NoticeTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: "bg-info-soft", icon: "text-info", Icon: Info },
  warning: { box: "bg-warning-soft", icon: "text-warning", Icon: AlertTriangle },
  danger: { box: "bg-danger-soft", icon: "text-danger", Icon: OctagonAlert },
  positive: { box: "bg-spark-soft", icon: "text-spark-ink", Icon: CircleCheck },
};

/** An inline message. Errors and warnings use this rather than coloured strips. */
export function Notice({
  tone = "info",
  title,
  action,
  className,
  children,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const { box, icon, Icon } = NOTICE_TONE[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={cn(
        "flex gap-3 rounded-lg px-3.5 py-3 text-[13px] leading-[18px] text-ink",
        // One message beside its button reads as a row; a titled one starts with its title.
        title ? "items-start" : "items-center",
        box,
        className,
      )}
    >
      <Icon
        className={cn("size-4 shrink-0", title ? "mt-px" : undefined, icon)}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && (
          <div className={cn("break-words", title ? "mt-0.5" : undefined)}>{children}</div>
        )}
      </div>
      {action && <div className="flex shrink-0 gap-2 self-center">{action}</div>}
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
    <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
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

/** Two to four mutually exclusive options, such as language or theme. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  orientation = "horizontal",
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: ReactNode; title?: string }>;
  onChange: (value: T) => void;
  /** Vertical stacks the options, for the editor's icon rail. */
  orientation?: "horizontal" | "vertical";
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex gap-0.5 rounded-md border border-line bg-surface-0 p-0.5",
        orientation === "vertical" && "flex-col",
      )}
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
            orientation === "vertical" && "w-8 px-0",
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

/** The language of the interface: its short code on a button, every language in its menu. */
export function LocalePicker({
  label,
  value,
  onChange,
  compact = false,
}: {
  label: string;
  value: Locale;
  onChange: (value: Locale) => void;
  /** Only the short code, for the editor's icon rail. */
  compact?: boolean;
}) {
  return (
    <label
      className={cn(
        "relative inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line bg-surface-0 text-xs leading-4 font-medium text-ink transition-colors hover:border-line-strong focus-within:ring-2 focus-within:ring-accent/40 [&_svg]:size-3.5",
        compact ? "w-9" : "px-2.5",
      )}
      title={label}
    >
      <span className="visually-hidden">{label}</span>
      {!compact && <Globe aria-hidden="true" className="text-ink-muted" />}
      <span aria-hidden="true">
        {compact ? LOCALE_META[value].shortLabel : LOCALE_META[value].label}
      </span>
      <select
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          if (isLocale(next)) {
            onChange(next);
          }
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {SUPPORTED_LOCALES.map((code) => (
          <option key={code} value={code}>
            {LOCALE_META[code].label}
          </option>
        ))}
      </select>
    </label>
  );
}

const DIALOG_WIDTH = {
  md: "max-w-[480px]",
  lg: "max-w-[720px]",
  xl: "max-w-4xl",
} as const;

/** A modal built on the native <dialog> element. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  size = "md",
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: keyof typeof DIALOG_WIDTH;
  /** Actions, right-aligned in a `surface-1` footer. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { copy } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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

  // Progressive enhancement fallback for browsers without native `closedby="any"` (e.g., Safari).
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const outside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    const onDown = (event: PointerEvent) => {
      pressedOutside = outside(event);
    };
    const onUp = (event: PointerEvent) => {
      if (pressedOutside && outside(event)) {
        dialog.close();
      }
      pressedOutside = false;
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: "any" } as Record<string, string>)}
      className={cn(
        "m-auto max-h-[90dvh] w-[calc(100%-32px)] overflow-y-auto rounded-xl border border-line bg-surface-2 p-0 text-ink shadow-pop",
        DIALOG_WIDTH[size],
      )}
    >
      <div className="flex items-start gap-4 px-6 pt-6">
        <div className="min-w-0 flex-1">
          <h1
            id={titleId}
            className="font-display text-[19px] leading-6 font-[650] tracking-[-0.01em]"
          >
            {title}
          </h1>
          {description && <p className="mt-1.5 text-sm text-ink-muted">{description}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={copy.common.close}
          className={appButtonClass("ghost", "icon", "-mt-1 -mr-2 size-7")}
        >
          <X />
        </button>
      </div>
      <div className="grid gap-4 px-6 pt-5 pb-6">{children}</div>
      {footer && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface-1 px-6 py-4">
          {footer}
        </div>
      )}
    </dialog>
  );
}

/** Copies `value` to the clipboard and says so for a moment. */
export function CopyButton({
  value,
  label,
  className,
}: {
  value: string;
  /** Visible text before copying; "Copy" when omitted. */
  label?: string;
  className?: string;
}) {
  const { copy } = useI18n();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const write = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // The Clipboard API is unavailable in insecure or restricted contexts.
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => void write()}
      className={className}
    >
      {copied ? <Check className="text-spark-ink" /> : <Copy />}
      {copied ? copy.botPages.copied : (label ?? copy.botPages.copy)}
    </Button>
  );
}

/** Links between the sections of one page, drawn as underlined tabs. */
export function TabNav({
  label,
  items,
}: {
  label: string;
  items: ReadonlyArray<{ to: string; label: string; end?: boolean }>;
}) {
  return (
    <nav aria-label={label} className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cn(
              "-mb-px inline-flex h-10 shrink-0 items-center border-b-2 px-3 text-[13px] leading-[18px] font-medium whitespace-nowrap transition-colors",
              isActive
                ? "border-spark text-ink"
                : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink",
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
