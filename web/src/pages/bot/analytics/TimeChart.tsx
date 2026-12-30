import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { Table2, ChartLine } from "lucide-react";
import { Button, Panel, PanelBody, PanelHeader } from "../../../components/ui.tsx";
import { useI18n } from "../../../lib/useI18n.ts";
import { cn } from "../../../lib/styles.ts";
import { axisTicks, labelIndexes, segments } from "./figures.ts";

const HEIGHT = 200;
const TOP = 10;
const BOTTOM = 24;
const LEFT = 52;
const PLOT_HEIGHT = HEIGHT - TOP - BOTTOM;
const MAX_BAR = 24;
const GAP = 2;
const LABEL_WIDTH = 84;
const TOOLTIP_WIDTH = 190;

export interface ChartSeries {
  key: string;
  label: string;
  /** Fill of the legend's mark, and the stroke or fill of the chart's. */
  mark: string;
  shape: string;
  values: ReadonlyArray<number | null>;
}

/** A column with a rounded top and a flat base. */
function column(x: number, y: number, width: number, height: number): string {
  const radius = Math.min(4, width / 2, height);
  return `M${x},${y + height}V${y + radius}Q${x},${y} ${x + radius},${y}H${x + width - radius}Q${x + width},${y} ${x + width},${y + radius}V${y + height}Z`;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/**
 * A panel with figures over time, as stacked columns or as lines, and the same figures as a
 * table. Pointing at the chart, or the arrow keys, read one step.
 */
export function TimeChart({
  title,
  kind,
  series,
  labels,
  details,
  format,
}: {
  title: string;
  /** `columns` stack the series, the first one at the base. */
  kind: "columns" | "lines";
  series: readonly ChartSeries[];
  /** The short name of each step, for the axis. */
  labels: readonly string[];
  /** The full name of each step, for the tooltip and the table. */
  details: readonly string[];
  format: (value: number) => string;
}) {
  const { copy } = useI18n();
  const text = copy.botPages.analytics;
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  const count = labels.length;
  const highest = Math.max(
    0,
    ...labels.map((_, index) => {
      const values = series.map((one) => one.values[index] ?? 0);
      return kind === "columns"
        ? values.reduce((sum, value) => sum + value, 0)
        : Math.max(...values);
    }),
  );
  const ticks = axisTicks(highest);
  const top = ticks[ticks.length - 1];
  const plotWidth = Math.max(0, width - LEFT);
  const slot = count > 0 ? plotWidth / count : 0;
  const barWidth = Math.max(1, Math.min(MAX_BAR, slot - GAP));
  const center = (index: number) => LEFT + slot * (index + 0.5);
  const y = (value: number) => TOP + PLOT_HEIGHT * (1 - value / top);
  const shownLabels = labelIndexes(count, Math.floor(plotWidth / LABEL_WIDTH));

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left - LEFT;
    setActive(slot > 0 ? Math.min(count - 1, Math.max(0, Math.floor(x / slot))) : null);
  };
  const press = (event: KeyboardEvent) => {
    const last = count - 1;
    const next: Record<string, number> = {
      ArrowLeft: Math.max(0, (active ?? count) - 1),
      ArrowRight: Math.min(last, (active ?? -1) + 1),
      Home: 0,
      End: last,
    };
    if (event.key === "Escape") setActive(null);
    else if (event.key in next) {
      event.preventDefault();
      setActive(next[event.key]);
    }
  };

  return (
    <Panel>
      <PanelHeader
        title={title}
        action={
          <Button
            size="icon"
            variant="ghost"
            className="size-7"
            aria-pressed={asTable}
            aria-label={text.showTable}
            title={text.showTable}
            onClick={() => setAsTable(!asTable)}
          >
            {asTable ? <ChartLine /> : <Table2 />}
          </Button>
        }
      />
      <PanelBody className="p-4">
        <ul className="mb-3 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
          {series.map((one) => (
            <li key={one.key} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  "inline-block",
                  kind === "lines" ? "h-0.5 w-3 rounded-full" : "size-2 rounded-xs",
                  one.mark,
                )}
              />
              {one.label}
            </li>
          ))}
        </ul>
        {asTable ? (
          <div className="max-h-[200px] overflow-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <caption className="visually-hidden">{title}</caption>
              <thead className="sticky top-0 bg-surface-1 text-ink-muted">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">{text.time}</th>
                  {series.map((one) => (
                    <th key={one.key} className="py-1.5 pl-3 text-right font-medium">
                      {one.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {details.map((detail, index) => (
                  <tr key={detail} className="border-t border-line">
                    <th scope="row" className="py-1.5 pr-3 font-normal text-ink-muted">
                      {detail}
                    </th>
                    {series.map((one) => {
                      const value = one.values[index];
                      return (
                        <td key={one.key} className="py-1.5 pl-3 text-right">
                          {value === null ? "–" : format(value)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div
            ref={ref}
            role="application"
            aria-label={title}
            tabIndex={0}
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={press}
            className="relative h-[200px] rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {width > 0 && (
              <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
                {ticks.map((tick) => (
                  <g key={tick}>
                    <line
                      x1={LEFT}
                      x2={width}
                      y1={y(tick)}
                      y2={y(tick)}
                      className="stroke-line"
                      shapeRendering="crispEdges"
                    />
                    <text
                      x={LEFT - 8}
                      y={y(tick)}
                      dy="0.32em"
                      textAnchor="end"
                      className="fill-ink-muted text-[11px] tabular-nums"
                    >
                      {format(tick)}
                    </text>
                  </g>
                ))}
                {shownLabels.map((index) => (
                  <text
                    key={index}
                    x={index === 0 ? LEFT : center(index)}
                    y={HEIGHT - 6}
                    textAnchor={index === 0 ? "start" : "middle"}
                    className="fill-ink-muted text-[11px] tabular-nums"
                  >
                    {labels[index]}
                  </text>
                ))}
                {active !== null && (
                  <line
                    x1={center(active)}
                    x2={center(active)}
                    y1={TOP}
                    y2={TOP + PLOT_HEIGHT}
                    className="stroke-line-strong"
                  />
                )}
                {kind === "columns"
                  ? labels.map((label, index) => {
                      let base = 0;
                      const filled = series.filter((one) => (one.values[index] ?? 0) > 0);
                      return (
                        <g
                          key={`${label}-${index}`}
                          opacity={active === null || active === index ? 1 : 0.55}
                        >
                          {filled.map((one, layer) => {
                            const value = one.values[index] ?? 0;
                            const bottom = y(base) - (layer > 0 ? GAP : 0);
                            base += value;
                            // A single failure among thousands of runs still shows.
                            const height = Math.max(2, bottom - y(base));
                            const x = center(index) - barWidth / 2;
                            return layer === filled.length - 1 ? (
                              <path
                                key={one.key}
                                d={column(x, bottom - height, barWidth, height)}
                                className={one.shape}
                              />
                            ) : (
                              <rect
                                key={one.key}
                                x={x}
                                y={bottom - height}
                                width={barWidth}
                                height={height}
                                className={one.shape}
                              />
                            );
                          })}
                        </g>
                      );
                    })
                  : series.map((one) => (
                      <g key={one.key} className={one.shape}>
                        {segments(one.values).map((indexes) =>
                          indexes.length === 1 ? (
                            <circle
                              key={indexes[0]}
                              cx={center(indexes[0])}
                              cy={y(one.values[indexes[0]] ?? 0)}
                              r={3}
                              fill="currentColor"
                            />
                          ) : (
                            <polyline
                              key={indexes[0]}
                              points={indexes
                                .map((index) => `${center(index)},${y(one.values[index] ?? 0)}`)
                                .join(" ")}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2}
                              strokeLinejoin="round"
                              strokeLinecap="round"
                            />
                          ),
                        )}
                        {active !== null && one.values[active] !== null && (
                          <circle
                            cx={center(active)}
                            cy={y(one.values[active] ?? 0)}
                            r={4}
                            fill="currentColor"
                            className="stroke-surface-1"
                            strokeWidth={2}
                          />
                        )}
                      </g>
                    ))}
              </svg>
            )}
            <div
              aria-live="polite"
              className={
                active === null
                  ? "visually-hidden"
                  : "pointer-events-none absolute top-1 z-10 rounded-md border border-line-strong bg-surface-2 px-2.5 py-2 text-xs shadow-float"
              }
              style={
                active === null
                  ? undefined
                  : {
                      width: TOOLTIP_WIDTH,
                      left:
                        center(active) + 12 + TOOLTIP_WIDTH > width
                          ? Math.max(0, center(active) - 12 - TOOLTIP_WIDTH)
                          : center(active) + 12,
                    }
              }
            >
              {active !== null && (
                <>
                  <p className="mb-1 text-ink-muted">{details[active]}</p>
                  {series.map((one) => {
                    const value = one.values[active];
                    return (
                      <p key={one.key} className="flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={cn("h-0.5 w-3 shrink-0 rounded-full", one.mark)}
                        />
                        <span className="min-w-0 flex-1 truncate text-ink-muted">{one.label}</span>
                        <span className="font-semibold text-ink tabular-nums">
                          {value === null ? "–" : format(value)}
                        </span>
                      </p>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        )}
      </PanelBody>
    </Panel>
  );
}
