import { useSyncExternalStore } from "react";
import { Bell } from "lucide-react";
import { Link } from "react-router";
import { CHANGELOG_FEEDS } from "../data/changelogFeed.ts";
import { blogPostPageKind, publicRoutePath } from "../data/publicRoutes.ts";
import type { Locale } from "../i18n/locales.ts";
import { sayIn } from "../lib/say.ts";
import { latestRelease } from "../data/releasePosts.ts";
import { cn } from "../lib/styles.ts";

// Both responsive bells share one poller. Keep the editor mounted when a release ships.
const listeners = new Set<() => void>();
let timer: number | undefined;
let checking = false;
let current = latestRelease?.version ?? "";

function refresh() {
  for (const listener of listeners) listener();
}

async function checkVersion() {
  if (checking || document.hidden) return;
  checking = true;
  try {
    const response = await fetch(CHANGELOG_FEEDS.en, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const version = response.headers.get("x-disblock-version");
    if (!response.ok || !version || !/^(?:none|\d+\.\d+\.\d+)$/.test(version)) return;
    current = version === "none" ? "" : version;
    refresh();
  } catch {
    // Keep the last known release while offline.
  } finally {
    checking = false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("storage", refresh);
    window.addEventListener("disblock:release-read", refresh);
    document.addEventListener("visibilitychange", checkVersion);
    timer = window.setInterval(checkVersion, 15_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", checkVersion);
    window.removeEventListener("storage", refresh);
    window.removeEventListener("disblock:release-read", refresh);
  };
}

function snapshot() {
  const key = `disblock:read:release-${current.replaceAll(".", "-")}`;
  try {
    return current && !localStorage.getItem(key) ? `new:${current}` : current;
  } catch {
    return current;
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
  const state = useSyncExternalStore(subscribe, snapshot, () => latestRelease?.version ?? "");
  if (!state) return null;
  const unread = state.startsWith("new:");
  const version = state.replace(/^new:/, "");
  const say = sayIn(locale);
  const label = say("What's new", "Nouveautés");
  const badge = say("New release", "Nouvelle version");
  const title = `${unread ? badge : label} · Disblock v${version}`;
  return (
    <Link
      to={publicRoutePath(locale, blogPostPageKind(`release-${version.replaceAll(".", "-")}`))}
      reloadDocument={version !== latestRelease?.version}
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
          <span className="ml-auto text-xs">v{version}</span>
        </>
      )}
    </Link>
  );
}
