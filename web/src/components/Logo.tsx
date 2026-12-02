import { cn } from "../lib/styles.ts";

/** The Disblock mark: a block with its notch and tab, lime on a dark tile in both themes. */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <rect width="32" height="32" rx="8" fill="#151713" />
      <path
        transform="translate(0 -0.5)"
        fill="#c6f135"
        d="M8 10a2 2 0 0 1 2-2h2l2 3h4l2-3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2l-2 3h-4l-2-3h-2a2 2 0 0 1-2-2z"
      />
    </svg>
  );
}

/** Mark and wordmark, for the public pages' header and footer. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5 text-ink">
      <LogoMark size={size} />
      <span className="font-display text-[19px] leading-6 font-bold tracking-[-0.015em]">
        Disblock
      </span>
    </span>
  );
}
