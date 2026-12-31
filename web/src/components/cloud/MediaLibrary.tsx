import { CloudUpload, ImageOff, Loader2, Pencil, Search, Trash2 } from "lucide-react";
import { type DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api.ts";
import { type CloudUsage, type Media, mediaFileUrl } from "../../lib/media.ts";
import { importImage, ImportError } from "../../lib/mediaImport.ts";
import { rememberMedia } from "../../lib/mediaNames.ts";
import { formatBytes, formatCount } from "../../lib/plan.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { Button, Input, Notice } from "../ui.tsx";
import { cloudCopy } from "./copy.ts";
import { DeleteMediaDialog, RenameMediaDialog } from "./MediaDialogs.tsx";

/** Long enough for a word to be typed before it is searched. */
const SEARCH_DELAY_MS = 250;

/** The chequered ground behind transparent images. */
const CHEQUERS =
  "bg-[conic-gradient(var(--surface-3)_25%,var(--surface-1)_0_50%,var(--surface-3)_0_75%,var(--surface-1)_0)] bg-size-[16px_16px]";

interface Found {
  query: string;
  items: Media[];
  next: string | null;
}

function Usage({ botId, usage }: { botId: string; usage: CloudUsage }) {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const share = Math.min(100, (usage.bytes / usage.quota.bytes) * 100);
  const isFull = usage.bytes >= usage.quota.bytes || usage.files >= usage.quota.files;
  const used = copy.usage(formatBytes(usage.bytes, locale), formatBytes(usage.quota.bytes, locale));
  return (
    <div className="text-[13px] leading-[18px]">
      <div className="flex flex-wrap justify-between gap-x-4">
        <span className="font-medium tabular-nums">{used}</span>
        <span className="text-ink-muted tabular-nums">
          {copy.files(formatCount(usage.files, locale), formatCount(usage.quota.files, locale))}
        </span>
      </div>
      <div
        role="meter"
        aria-label={copy.usageLabel}
        aria-valuemin={0}
        aria-valuemax={usage.quota.bytes}
        aria-valuenow={usage.bytes}
        aria-valuetext={used}
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3"
      >
        <div
          className={cn("h-full rounded-full", isFull ? "bg-danger" : "bg-spark")}
          style={{ width: `${share}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-ink-muted">
        {copy.quotaNote}{" "}
        <Link to={`/bots/${botId}/billing`} className="underline hover:text-ink">
          {copy.upgrade}
        </Link>
      </p>
    </div>
  );
}

/** Browsers name what is dragged from the desktop `Files`. */
function carriesFiles({ dataTransfer }: DragEvent): boolean {
  return dataTransfer.types.some((type) => type === "Files");
}

function Thumbnail({ botId, media }: { botId: string; media: Media }) {
  return (
    <img
      src={mediaFileUrl(botId, media.id)}
      alt=""
      loading="lazy"
      className={cn("aspect-[4/3] w-full object-contain", CHEQUERS)}
    />
  );
}

/**
 * The images of a bot: found by name, imported, and either picked (`onPick`) or renamed
 * and deleted.
 */
export function MediaLibrary({
  botId,
  onPick,
}: {
  botId: string;
  onPick?: (media: Media) => void;
}) {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const picker = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [usage, setUsage] = useState<CloudUsage | null>(null);
  const [isBroken, setBroken] = useState(false);
  const [isLoadingMore, setLoadingMore] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [isOver, setOver] = useState(false);
  const [renamed, setRenamed] = useState<Media | null>(null);
  const [deleted, setDeleted] = useState<Media | null>(null);
  const latest = useRef(0);

  const load = useCallback(
    async (search: string) => {
      latest.current += 1;
      const request = latest.current;
      try {
        const page = await api.mediaPage(botId, search);
        page.items.forEach((media) => rememberMedia(botId, media));
        // A search typed since then answers instead.
        if (request === latest.current) {
          setFound({ query: search, items: page.items, next: page.next });
          setUsage(page.usage);
          setBroken(false);
        }
      } catch {
        if (request === latest.current) {
          setBroken(true);
        }
      }
    },
    [botId, setFound],
  );

  const search = query.trim();
  const wanted = useRef(search);
  const isFirst = found === null;
  useEffect(() => {
    wanted.current = search;
    const timer = window.setTimeout(() => void load(search), isFirst ? 0 : SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
    // Only what is typed starts a search: not its first answer.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [load, search]);

  const loadMore = async () => {
    if (!found?.next) {
      return;
    }
    const request = latest.current;
    setLoadingMore(true);
    try {
      const page = await api.mediaPage(botId, found.query, found.next);
      page.items.forEach((media) => rememberMedia(botId, media));
      if (request === latest.current) {
        setFound({ ...found, items: [...found.items, ...page.items], next: page.next });
      }
    } catch {
      setBroken(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const importAll = async (files: readonly File[]) => {
    if (files.length === 0 || progress) {
      return;
    }
    // What comes in is shown, unless something is searched meanwhile.
    setQuery("");
    setProblems([]);
    const failed: string[] = [];
    let last: Media | null = null;
    // One at a time: a large picture takes a lot of memory once open.
    for (const [index, file] of files.entries()) {
      setProgress({ done: index + 1, total: files.length });
      try {
        // oxlint-disable-next-line no-await-in-loop -- see above
        last = await importImage(botId, file);
        rememberMedia(botId, last);
      } catch (error) {
        const reason =
          error instanceof ImportError
            ? copy.problems[error.problem]
            : error instanceof Error
              ? error.message
              : copy.problems.upload;
        failed.push(copy.failed(file.name, reason));
      }
    }
    setProgress(null);
    setProblems(failed);
    if (onPick && last && files.length === 1) {
      onPick(last);
      return;
    }
    await load(wanted.current);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void importAll(Array.from(event.dataTransfer.files));
  };

  return (
    <div
      className={cn(
        "grid gap-5 rounded-lg outline-2 outline-offset-8 outline-transparent transition-[outline-color]",
        isOver && "outline-focus outline-dashed",
      )}
      onDragOver={(event) => {
        if (carriesFiles(event)) {
          event.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOver(false);
        }
      }}
      onDrop={onDrop}
    >
      <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
        <div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={progress !== null} onClick={() => picker.current?.click()}>
              {progress ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <CloudUpload aria-hidden="true" />
              )}
              {progress ? copy.importing(progress.done, progress.total) : copy.import}
            </Button>
            <div className="relative min-w-40 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                aria-label={copy.search}
                placeholder={copy.search}
                onChange={(event) => setQuery(event.target.value)}
                className="pl-8"
              />
            </div>
            <input
              ref={picker}
              type="file"
              accept="image/*"
              multiple={!onPick}
              hidden
              data-testid="cloud-files"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                // The same file can be picked again.
                event.target.value = "";
                void importAll(files);
              }}
            />
          </div>
          <p className="mt-2 text-xs text-ink-muted">{copy.dropHint}</p>
        </div>
        {usage && <Usage botId={botId} usage={usage} />}
      </div>

      {problems.length > 0 && (
        <Notice tone="danger">
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Notice>
      )}
      {isBroken && (
        <Notice
          tone="danger"
          action={
            <Button size="sm" variant="secondary" onClick={() => void load(search)}>
              {copy.retry}
            </Button>
          }
        >
          {copy.couldNotLoad}
        </Notice>
      )}

      {!found && !isBroken && (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-ink-muted" />
        </div>
      )}
      {found?.items.length === 0 && (
        <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-line-control px-6 py-14 text-center">
          <ImageOff className="mb-2 size-6 text-ink-faint" aria-hidden="true" />
          {found.query ? (
            <p className="text-sm text-ink-muted">{copy.noMatch(found.query)}</p>
          ) : (
            <>
              <p className="text-sm font-semibold">{copy.emptyTitle}</p>
              <p className="max-w-[44ch] text-[13px] text-ink-muted">{copy.emptyText}</p>
            </>
          )}
        </div>
      )}
      {found && found.items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {found.items.map((media) => (
            <li
              key={media.id}
              className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface-1"
            >
              {onPick ? (
                <button
                  type="button"
                  aria-label={copy.pick(media.name)}
                  onClick={() => onPick(media)}
                  className="block w-full cursor-pointer text-left hover:bg-surface-3"
                >
                  <Thumbnail botId={botId} media={media} />
                  <span className="block truncate px-2.5 py-2 text-[13px] font-medium">
                    {media.name}
                  </span>
                </button>
              ) : (
                <>
                  <Thumbnail botId={botId} media={media} />
                  <div className="flex items-center gap-1 py-1.5 pr-1.5 pl-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium" title={media.name}>
                        {media.name}
                      </p>
                      <p className="truncate text-xs text-ink-muted tabular-nums">
                        {media.width} × {media.height} · {formatBytes(media.bytes, locale)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={copy.rename(media.name)}
                      title={copy.rename(media.name)}
                      onClick={() => setRenamed(media)}
                      className={appButtonClass("ghost", "icon", "size-7")}
                    >
                      <Pencil />
                    </button>
                    <button
                      type="button"
                      aria-label={copy.delete(media.name)}
                      title={copy.delete(media.name)}
                      onClick={() => setDeleted(media)}
                      className={appButtonClass("ghost", "icon", "size-7")}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {found?.next && (
        <Button
          variant="secondary"
          className="justify-self-center"
          disabled={isLoadingMore}
          onClick={() => void loadMore()}
        >
          {copy.more}
        </Button>
      )}

      {renamed && (
        <RenameMediaDialog
          botId={botId}
          media={renamed}
          onClose={() => setRenamed(null)}
          onRenamed={(media) => {
            setRenamed(null);
            setFound(
              (current) =>
                current && {
                  ...current,
                  items: current.items.map((item) => (item.id === media.id ? media : item)),
                },
            );
          }}
        />
      )}
      {deleted && (
        <DeleteMediaDialog
          botId={botId}
          media={deleted}
          onClose={() => setDeleted(null)}
          onDeleted={() => {
            setDeleted(null);
            void load(search);
          }}
        />
      )}
    </div>
  );
}
