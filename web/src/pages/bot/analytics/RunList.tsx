import type { ReactNode } from "react";
import { Button, Notice } from "../../../components/ui.tsx";
import { cn } from "../../../lib/styles.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import type { useRunPages } from "./useRunPages.ts";

/** The pages of a list read so far, and how to read the next one. */
export function RunList<T extends { id: number }>({
  pages,
  empty,
  row,
}: {
  pages: ReturnType<typeof useRunPages<T>>;
  empty: string;
  row: (item: T) => ReactNode;
}) {
  const { copy } = useI18n();
  const { items, more, error, busy, loadMore } = pages;
  return (
    <>
      {error && (
        <Notice tone="danger" className="m-5">
          {error}
        </Notice>
      )}
      {items === null ? (
        !error && <div className="m-5 h-40 animate-pulse rounded-md bg-surface-2" />
      ) : items.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-ink-muted">{empty}</p>
      ) : (
        <ul
          aria-busy={busy}
          className={cn("divide-y divide-line transition-opacity", busy && "opacity-60")}
        >
          {items.map(row)}
        </ul>
      )}
      {more && (
        <div className="border-t border-line p-3 text-center">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void loadMore()}>
            {copy.botPages.analytics.loadMore}
          </Button>
        </div>
      )}
    </>
  );
}
