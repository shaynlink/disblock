import { use, useId, useState } from "react";
import { Clock } from "lucide-react";
import type { DiscordTimestampStyle } from "../../blocks/embedBuilder.ts";
import { DiscordText } from "../../components/DiscordText.tsx";
import {
  CopyButton,
  TOOL_INPUT,
  TOOL_LABEL,
  TOOL_PANEL,
  ToolLayout,
} from "../../components/ToolLayout.tsx";
import type { Locale } from "../../data/publicRoutes.ts";
import { loadToolsCopy } from "../../data/toolsData.ts";
import { appButtonClass, cn } from "../../lib/styles.ts";
import { useHydrated } from "../../lib/useHydrated.ts";

const SLUG = "discord-timestamp-generator";
const STYLES: DiscordTimestampStyle[] = ["t", "T", "d", "D", "f", "F", "R"];
/** The moment shown until the page runs in the browser: 1 January 2027, 20:00 UTC. */
const PRERENDER_UNIX = 1_798_833_600;
const HOUR = 3600;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The date and time fields of a moment, in the visitor's time zone or in UTC. */
function fieldsOf(unix: number, local: boolean): { date: string; time: string } {
  const at = new Date(unix * 1000);
  const [year, month, day, hours, minutes] = local
    ? [at.getFullYear(), at.getMonth() + 1, at.getDate(), at.getHours(), at.getMinutes()]
    : [
        at.getUTCFullYear(),
        at.getUTCMonth() + 1,
        at.getUTCDate(),
        at.getUTCHours(),
        at.getUTCMinutes(),
      ];
  return { date: `${year}-${pad(month)}-${pad(day)}`, time: `${pad(hours)}:${pad(minutes)}` };
}

/** The moment a date and a time field name, in the visitor's time zone. */
function unixOf(date: string, time: string): number | null {
  const at = new Date(`${date}T${time || "00:00"}`);
  return Number.isNaN(at.getTime()) ? null : Math.floor(at.getTime() / 1000);
}

/** `/tools/discord-timestamp-generator`. */
export function ToolPage({ locale, signedIn = false }: { locale: Locale; signedIn?: boolean }) {
  const copy = use(loadToolsCopy(locale));
  const ui = copy.ui[SLUG];
  const hydrated = useHydrated();
  const [now] = useState(() => Date.now());
  const [chosen, setChosen] = useState<number | null>(null);
  const [typedUnix, setTypedUnix] = useState<string | null>(null);
  const ids = { date: useId(), time: useId(), unix: useId() };

  // Until a visitor picks a moment: the next full hour, once the page knows the time.
  const unix = chosen ?? (hydrated ? Math.ceil(now / 1000 / HOUR) * HOUR : PRERENDER_UNIX);
  const fields = fieldsOf(unix, hydrated);
  const zone = hydrated ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const unixInvalid = typedUnix !== null && !/^-?\d{1,12}$/.test(typedUnix.trim());

  const pick = (value: number | null) => {
    if (value !== null) {
      setChosen(value);
      setTypedUnix(null);
    }
  };

  return (
    <ToolLayout locale={locale} slug={SLUG} copy={copy} signedIn={signedIn}>
      <div className="grid items-start gap-6 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className={cn(TOOL_PANEL, "space-y-5")}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <div>
              <label htmlFor={ids.date} className={TOOL_LABEL}>
                {ui.dateLabel}
              </label>
              <input
                id={ids.date}
                type="date"
                value={fields.date}
                onChange={(event) => pick(unixOf(event.target.value, fields.time))}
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
                value={fields.time}
                onChange={(event) => pick(unixOf(fields.date, event.target.value))}
                className={TOOL_INPUT}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-faint">{ui.timeZone(zone)}</p>
            <button
              type="button"
              onClick={() => pick(Math.floor(Date.now() / 1000))}
              className={appButtonClass("outline", "sm")}
            >
              <Clock aria-hidden="true" />
              {ui.now}
            </button>
          </div>
          <div>
            <label htmlFor={ids.unix} className={TOOL_LABEL}>
              {ui.unixLabel}
            </label>
            <input
              id={ids.unix}
              inputMode="numeric"
              value={typedUnix ?? String(unix)}
              aria-invalid={unixInvalid || undefined}
              onChange={(event) => {
                const text = event.target.value;
                setTypedUnix(text);
                if (/^-?\d{1,12}$/.test(text.trim())) {
                  setChosen(Number(text.trim()));
                }
              }}
              className={cn(TOOL_INPUT, "font-mono")}
            />
            {unixInvalid && <p className="mt-1 text-xs text-danger">{ui.invalidUnix}</p>}
          </div>
        </div>

        <div className={cn(TOOL_PANEL, "overflow-x-auto p-0 sm:p-0")}>
          <table className="w-full min-w-[520px] border-collapse text-left text-sm">
            <caption className="visually-hidden">{ui.tableCaption}</caption>
            <thead>
              <tr className="border-b border-line text-xs text-ink-faint">
                <th scope="col" className="px-4 py-3 font-medium">
                  {ui.styleColumn}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {ui.codeColumn}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {ui.previewColumn}
                </th>
                <td className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {STYLES.map((style) => {
                const code = `<t:${unix}:${style}>`;
                return (
                  <tr key={style} className="border-b border-line last:border-b-0">
                    <th scope="row" className="px-4 py-3 font-medium text-ink">
                      {ui.styles[style]}
                    </th>
                    <td className="px-4 py-3">
                      <code className="font-mono text-xs text-ink-muted">{code}</code>
                    </td>
                    <td className="px-4 py-3 text-[#dbdee1]">
                      <span className="rounded bg-[#313338] px-2 py-1">
                        <DiscordText text={code} inline locale={locale} />
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <CopyButton
                        text={code}
                        label={copy.common.copy}
                        copiedLabel={copy.common.copied}
                        ariaLabel={ui.copyCode(ui.styles[style])}
                        className={appButtonClass("ghost", "sm")}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </ToolLayout>
  );
}
