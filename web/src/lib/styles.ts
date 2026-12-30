/** Join class names, skipping falsy ones. */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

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

/**
 * Button classes of the signed-in app (Disblock design system): `default` is the one lime
 * primary action of a view, `outline` and `secondary` the raised secondary button.
 */
export function appButtonClass(
  variant: ButtonVariant = "default",
  size: ButtonSize = "default",
  className?: string,
): string {
  return cn(APP_BUTTON_BASE, APP_BUTTON_VARIANTS[variant], APP_BUTTON_SIZES[size], className);
}

/** A tool's button that adds an item: its label wraps when a language makes it wider than the panel. */
export const ADD_BUTTON_CLASS = appButtonClass(
  "outline",
  "sm",
  "h-auto! min-h-7 max-w-full whitespace-normal! py-1 text-left",
);

export type SiteButtonVariant = "spark" | "ink" | "line";

const SITE_BUTTON_BASE =
  "inline-flex max-w-full shrink-0 cursor-pointer select-none items-center justify-center gap-2.5 rounded-[10px] text-center font-semibold no-underline transition-[background-color,translate,box-shadow] duration-[120ms] ease-out active:translate-y-0.5 active:shadow-none [&_svg]:pointer-events-none [&_svg]:size-[1.15em] [&_svg]:shrink-0";

const SITE_BUTTON_VARIANTS: Record<SiteButtonVariant, string> = {
  spark: "bg-[#c6f135] text-[#141a00] shadow-[inset_0_-3px_0_rgb(20_26_0/0.28)] hover:bg-[#d4f763]",
  ink: "bg-[#151713] text-white shadow-[inset_0_-3px_0_rgb(255_255_255/0.16)] hover:bg-[#2c2f28]",
  line: "border-2 border-line-strong text-ink hover:bg-surface-1",
};

const SITE_BUTTON_SIZES = {
  sm: "min-h-9 px-3.5 py-1.5 text-[13px] leading-[18px]",
  lg: "min-h-13 px-6 py-3 text-base leading-5",
} as const;

/**
 * Button classes of the marketing pages, thick-edged like a block: `spark` is the one primary
 * action of a page, `ink` the same action on a lime block, `line` the secondary one.
 */
export function siteButtonClass(
  variant: SiteButtonVariant = "spark",
  size: keyof typeof SITE_BUTTON_SIZES = "lg",
  className?: string,
): string {
  return cn(SITE_BUTTON_BASE, SITE_BUTTON_VARIANTS[variant], SITE_BUTTON_SIZES[size], className);
}

/** Native <select> in the app, matching `Input`; index.css draws its chevron. */
export const SELECT_CLASS =
  "h-[34px] cursor-pointer rounded-md border border-line-control bg-surface-2 px-2.5 text-[13px] text-ink shadow-raise outline-none transition-colors hover:border-ink-muted focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45";

export const CHOICE_CLASS = "mt-0.5 size-4 shrink-0 accent-[var(--spark)]";
