import { use, useId, useMemo, useState } from "react";
import { Clock, RotateCcw } from "lucide-react";
import { DiscordText } from "../../components/DiscordText.tsx";
import {
  CopyButton,
  TOOL_INPUT,
  TOOL_LABEL,
  TOOL_PANEL,
  ToolLayout,
} from "../../components/ToolLayout.tsx";
import type { Locale } from "../../i18n/locales.ts";
import { loadToolsCopy } from "../../data/toolsData.ts";
import {
  dateToSnowflake,
  discordTimestampToken,
  extractSnowflakes,
} from "../../discord/snowflake.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";
import { useHydrated } from "../../lib/useHydrated.ts";

const SLUG = "discord-snowflake-decoder";
/** Deterministic moment used during SSR/prerender before hydration. */
const PRERENDER_MS = Date.UTC(2027, 0, 1, 20, 0, 0);

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUtcTimestamp(timestampMs: number): string {
  const d = new Date(timestampMs);
  const ms = String(d.getUTCMilliseconds()).padStart(3, "0");
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}.${ms} UTC`;
}

function formatRelativeAge(targetMs: number, referenceMs: number, locale: Locale): string {
  const diffSeconds = Math.round((targetMs - referenceMs) / 1000);
  const abs = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (abs < 60) return rtf.format(diffSeconds, "second");
  if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), "hour");
  if (abs < 2592000) return rtf.format(Math.round(diffSeconds / 86400), "day");
  if (abs < 31536000) return rtf.format(Math.round(diffSeconds / 2592000), "month");
  return rtf.format(Math.round(diffSeconds / 31536000), "year");
}

function dateFieldsOf(ms: number, local: boolean): { date: string; time: string } {
  const at = new Date(ms);
  const [y, m, d, h, min] = local
    ? [at.getFullYear(), at.getMonth() + 1, at.getDate(), at.getHours(), at.getMinutes()]
    : [
        at.getUTCFullYear(),
        at.getUTCMonth() + 1,
        at.getUTCDate(),
        at.getUTCHours(),
        at.getUTCMinutes(),
      ];
  return { date: `${y}-${pad2(m)}-${pad2(d)}`, time: `${pad2(h)}:${pad2(min)}` };
}

/** `/tools/discord-snowflake-decoder`. */
export function ToolPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = use(loadToolsCopy(locale));
  const ui = copy.ui[SLUG];
  const hydrated = useHydrated();
  const [now] = useState(() => Date.now());
  const [input, setInput] = useState(ui.sampleInput);
  const [chosenDateMs, setChosenDateMs] = useState<number | null>(null);
  const ids = { input: useId(), date: useId(), time: useId() };

  const extracted = useMemo(() => extractSnowflakes(input), [input]);
  const hasText = input.trim().length > 0;
  const referenceMs = hydrated ? now : PRERENDER_MS;
  const zone = hydrated ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";

  const activeMs = chosenDateMs ?? referenceMs;
  const reverseFields = dateFieldsOf(activeMs, hydrated);
  const reverseSnowflake = useMemo(() => dateToSnowflake(new Date(activeMs)), [activeMs]);

  const updateReverseDate = (date: string, time: string) => {
    const parsed = hydrated
      ? new Date(`${date}T${time || "00:00"}`)
      : new Date(`${date}T${time || "00:00"}Z`);
    if (!Number.isNaN(parsed.getTime())) {
      setChosenDateMs(parsed.getTime());
    }
  };

  return (
    <ToolLayout locale={locale} slug={SLUG} copy={copy} signedIn={signedIn}>
      <div className="grid items-start gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.9fr)]">
        <section aria-labelledby="decode-heading" className={cn(TOOL_PANEL, "space-y-5")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="decode-heading" className="font-display text-lg font-semibold text-ink">
              {ui.decodeHeading}
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setInput(ui.sampleInput)}
                className={appButtonClass("outline", "sm")}
              >
                <RotateCcw aria-hidden="true" />
                {ui.loadExample}
              </button>
              <button
                type="button"
                onClick={() => setInput("")}
                className={appButtonClass("ghost", "sm")}
              >
                {ui.clear}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor={ids.input} className={TOOL_LABEL}>
              {ui.inputLabel}
            </label>
            <input
              id={ids.input}
              type="text"
              value={input}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              aria-invalid={(hasText && extracted.length === 0) || undefined}
              aria-describedby={`${ids.input}-hint`}
              onChange={(event) => setInput(event.target.value)}
              className={cn(TOOL_INPUT, "font-mono text-sm")}
            />
            <p id={`${ids.input}-hint`} className="mt-1 text-xs text-ink-faint">
              {ui.inputHint}
            </p>
          </div>

          {!hasText ? (
            <p className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-ink-muted">
              {ui.emptyState}
            </p>
          ) : extracted.length === 0 ? (
            <p className="text-sm text-danger" role="status">
              {ui.invalidInput}
            </p>
          ) : (
            <div className="space-y-4">
              {extracted.map((entry) => {
                const { decoded } = entry;
                const localFormatted = hydrated
                  ? new Intl.DateTimeFormat(locale, {
                      dateStyle: "full",
                      timeStyle: "medium",
                    }).format(new Date(decoded.timestampMs))
                  : formatUtcTimestamp(decoded.timestampMs);
                const token = discordTimestampToken(decoded.unixSeconds, "F");
                return (
                  <article
                    key={`${entry.kind}-${decoded.id}`}
                    className="space-y-4 rounded-lg border border-line bg-surface-0 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-spark-soft px-2 py-0.5 text-xs font-medium text-spark-ink">
                          {ui.kinds[entry.kind]}
                        </span>
                        <code className="font-mono text-sm font-semibold text-ink">
                          {decoded.id}
                        </code>
                      </div>
                      <CopyButton
                        text={decoded.id}
                        label={copy.common.copy}
                        copiedLabel={copy.common.copied}
                        className={appButtonClass("ghost", "sm")}
                      />
                    </div>

                    <dl className="grid gap-3 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-ink-faint">{ui.localDateLabel}</dt>
                        <dd className="mt-0.5 font-medium text-ink">{localFormatted}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-faint">{ui.utcDateLabel}</dt>
                        <dd className="mt-0.5 font-mono text-xs text-ink">
                          {formatUtcTimestamp(decoded.timestampMs)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-faint">{ui.ageLabel}</dt>
                        <dd className="mt-0.5 text-ink">
                          {formatRelativeAge(decoded.timestampMs, referenceMs, locale)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-faint">{ui.timestampCodeLabel}</dt>
                        <dd className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="rounded bg-[#313338] px-2 py-0.5 text-xs text-[#dbdee1]">
                            <DiscordText text={token} inline locale={locale} />
                          </span>
                          <code className="font-mono text-xs text-ink-muted">{token}</code>
                          <CopyButton
                            text={token}
                            label={copy.common.copy}
                            copiedLabel={copy.common.copied}
                            className={appButtonClass("ghost", "sm")}
                          />
                        </dd>
                      </div>
                    </dl>

                    <dl className="grid grid-cols-3 gap-3 border-t border-line pt-3 text-sm">
                      <div>
                        <dt className="text-xs text-ink-faint">{ui.workerLabel}</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-ink">
                          {decoded.workerId}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-faint">{ui.processLabel}</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-ink">
                          {decoded.processId}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-faint">{ui.incrementLabel}</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-ink">
                          {decoded.increment}
                        </dd>
                      </div>
                    </dl>
                  </article>
                );
              })}
              <p className="text-xs text-ink-faint">{ui.timeZone(zone)}</p>
            </div>
          )}
        </section>

        <section
          aria-labelledby="reverse-heading"
          className={cn(TOOL_PANEL, "space-y-5 lg:sticky lg:top-24")}
        >
          <h2 id="reverse-heading" className="font-display text-lg font-semibold text-ink">
            {ui.reverseHeading}
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted">{ui.reverseHint}</p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={ids.date} className={TOOL_LABEL}>
                {ui.dateLabel}
              </label>
              <input
                id={ids.date}
                type="date"
                value={reverseFields.date}
                onChange={(event) => updateReverseDate(event.target.value, reverseFields.time)}
                className={TOOL_INPUT}
              />
            </div>
            <div>
              <label htmlFor={ids.time} className={TOOL_LABEL}>
                {ui.timeLabel}
              </label>
              <input
                id={ids.time}
                type="time"
                value={reverseFields.time}
                onChange={(event) => updateReverseDate(reverseFields.date, event.target.value)}
                className={TOOL_INPUT}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-faint">{ui.timeZone(zone)}</p>
            <button
              type="button"
              onClick={() => setChosenDateMs(Date.now())}
              className={appButtonClass("outline", "sm")}
            >
              <Clock aria-hidden="true" />
              {ui.now}
            </button>
          </div>

          <div className="border-t border-line pt-4">
            <p className={TOOL_LABEL}>{ui.reverseResultLabel}</p>
            {reverseSnowflake ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-0 p-3">
                <code className="font-mono text-base font-semibold text-ink">
                  {reverseSnowflake}
                </code>
                <CopyButton
                  text={reverseSnowflake}
                  label={copy.common.copy}
                  copiedLabel={copy.common.copied}
                />
              </div>
            ) : (
              <p className="text-sm text-danger" role="status">
                {ui.beforeEpochError}
              </p>
            )}
          </div>
        </section>
      </div>
    </ToolLayout>
  );
}
