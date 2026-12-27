import type { ReactNode } from "react";

/** A checkbox or a radio button with its label and what choosing it means. */
export function Choice({
  control,
  label,
  hint,
  tag,
}: {
  control: ReactNode;
  label: string;
  hint?: string;
  tag?: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-sm">
      {control}
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 font-medium">
          {label}
          {tag}
        </span>
        {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
      </span>
    </label>
  );
}
