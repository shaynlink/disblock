import { useSyncExternalStore } from "react";
import { Bell } from "lucide-react";
import { Link } from "react-router";
import { type Locale, blogPostPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import { latestRelease } from "../data/releasePosts.ts";
import { cn } from "../lib/styles.ts";

function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener("disblock:release-read", refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener("disblock:release-read", refresh);
  };
}

function isUnread() {
  try {
    return !localStorage.getItem(`disblock:read:${latestRelease?.slug}`);
  } catch {
    return false;
  }
}

export function ReleaseBell({
  locale,
  className,
  expanded,
}: {
  locale: Locale;
  className?: string;
  expanded?: boolean;
}) {
  const unread = useSyncExternalStore(subscribe, isUnread, () => false);
  if (!latestRelease) return null;
  const label = locale === "fr" ? "Nouveautés" : "What's new";
  const badge = locale === "fr" ? "Nouvelle version" : "New release";
  const title = `${unread ? badge : label} · Disblock v${latestRelease.version}`;
  return (
    <Link
      to={publicRoutePath(locale, blogPostPageKind(latestRelease.slug))}
      aria-label={title}
      title={title}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-3 hover:text-ink",
        className,
      )}
    >
      <span className="relative">
        <Bell className="size-[18px]" aria-hidden="true" />
        {unread && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-spark-ink ring-2 ring-surface-0"
          />
        )}
      </span>
      {expanded && (
        <>
          <span>{label}</span>
          <span className="ml-auto text-xs">v{latestRelease.version}</span>
        </>
      )}
    </Link>
  );
}
