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

/** Native <select> in the app, matching `Input`. */
export const SELECT_CLASS =
  "h-[34px] cursor-pointer rounded-md border border-line-control bg-surface-2 px-2.5 text-[13px] text-ink shadow-raise outline-none transition-colors hover:border-ink-muted focus-visible:border-focus focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45";
