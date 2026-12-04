import type { ComponentProps } from "react";
import { cn } from "../lib/styles.ts";

export type TagTone = "neutral" | "accent" | "warning" | "danger" | "info" | "outline";

const TAG_TONE: Record<TagTone, string> = {
  neutral: "bg-surface-3 text-ink-muted",
  accent: "bg-spark-soft text-spark-ink",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  outline: "bg-transparent text-ink-muted shadow-[inset_0_0_0_1px_var(--line-strong)]",
};

/** A short label: counts, states, plan names. */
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
