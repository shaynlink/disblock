import { useCallback, useState } from "react";
import { api } from "../../../api.ts";
import { Panel, PanelHeader, Segmented } from "../../../components/ui.tsx";
import { savedText } from "../../../lib/say.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import type { RunFilters } from "../../../types.ts";
import { RunList } from "./RunList.tsx";
import { RunRow } from "./RunRow.tsx";
import { SearchInput } from "./SearchInput.tsx";
import type { SectionProps } from "./section.ts";
import { useRunPages } from "./useRunPages.ts";

/** Every run the plan keeps, each with its trace. */
export function TracesSection({ botId, environment, refresh }: SectionProps) {
  const { locale, copy } = useI18n();
  const text = copy.botPages.analytics;
  const [status, setStatus] = useState<RunFilters["status"]>("all");
  const [sort, setSort] = useState<RunFilters["sort"]>("newest");
  const [q, setQ] = useState("");
  const load = useCallback(
    (before: number | null) => api.botRuns(botId, environment, { status, sort, q }, before),
    [botId, environment, status, sort, q],
  );
  const pages = useRunPages(load, refresh, `${botId}/${environment}`, text.loadFailed);

  return (
    <Panel>
      <PanelHeader
        title={text.traces}
        description={text.tracesDescription}
        action={
          <>
            <Segmented
              label={copy.botPages.activity.statusFilter}
              value={status}
              onChange={setStatus}
              options={[
                { value: "all", label: copy.activity.all },
                { value: "success", label: copy.activity.success },
                { value: "failed", label: copy.activity.failed },
              ]}
            />
            <Segmented
              label={text.sortLabel}
              value={sort}
              onChange={setSort}
              options={[
                { value: "newest", label: text.newest },
                { value: "slowest", label: text.slowest },
              ]}
            />
            <SearchInput
              label={copy.activity.searchAria}
              placeholder={copy.activity.searchPlaceholder}
              onSearch={setQ}
            />
          </>
        }
      />
      <RunList
        pages={pages}
        empty={q || status !== "all" ? copy.activity.noMatch : copy.activity.noRunsYet}
        row={(run) => (
          <RunRow key={run.id} botId={botId} run={run}>
            {run.error && (
              <span className="mt-0.5 line-clamp-1 text-xs text-danger">
                {savedText(run.error, run.error_fr, locale)}
              </span>
            )}
          </RunRow>
        )}
      />
    </Panel>
  );
}
