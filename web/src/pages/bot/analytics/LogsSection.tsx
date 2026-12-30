import { useCallback, useState } from "react";
import { api } from "../../../api.ts";
import { stepName } from "../../../blocks/stepNames.ts";
import { Tag } from "../../../components/Tag.tsx";
import { Panel, PanelHeader, Segmented } from "../../../components/ui.tsx";
import { savedText } from "../../../lib/say.ts";
import { useI18n } from "../../../lib/useI18n.ts";
import { useSay } from "../../../lib/useSay.ts";
import type { RunLogEntry, RunStep } from "../../../types.ts";
import { RunList } from "./RunList.tsx";
import { RunRow } from "./RunRow.tsx";
import { SearchInput } from "./SearchInput.tsx";
import { formatDuration } from "./figures.ts";
import type { SectionProps } from "./section.ts";
import { useRunPages } from "./useRunPages.ts";

function Line({ line }: { line: RunStep }) {
  const { locale } = useI18n();
  return (
    <span className="flex items-start gap-2">
      <Tag tone="info">{stepName(line.kind, locale)}</Tag>
      <span className="min-w-0 pt-0.5 font-mono text-xs leading-4 break-words whitespace-pre-wrap">
        {line.detail}
        {line.kind === "measure_duration" && ` · ${formatDuration(line.ms, locale)}`}
      </span>
    </span>
  );
}

function LogRow({ botId, entry }: { botId: string; entry: RunLogEntry }) {
  const { locale } = useI18n();
  const say = useSay();
  return (
    <RunRow botId={botId} run={entry}>
      <span className="mt-1.5 grid gap-1">
        {entry.lines.map((line, index) => (
          <Line key={index} line={line} />
        ))}
        {entry.error && (
          <span className="flex items-start gap-2">
            <Tag tone="danger">{say("Failed", "Échouée")}</Tag>
            <span className="min-w-0 pt-0.5 text-xs leading-4 break-words text-danger">
              {savedText(entry.error, entry.error_fr, locale)}
            </span>
          </span>
        )}
      </span>
    </RunRow>
  );
}

/** What the bot wrote in its log, and what failed. */
export function LogsSection({ botId, environment, refresh }: SectionProps) {
  const { copy } = useI18n();
  const text = copy.botPages.analytics;
  const [level, setLevel] = useState<"all" | "failed">("all");
  const [q, setQ] = useState("");
  const load = useCallback(
    (before: number | null) =>
      api.botLogs(botId, environment, { errors: level === "failed", q }, before),
    [botId, environment, level, q],
  );
  const pages = useRunPages(load, refresh, `${botId}/${environment}`, text.loadFailed);

  return (
    <Panel>
      <PanelHeader
        title={text.logs}
        description={text.logsDescription}
        action={
          <>
            <Segmented
              label={copy.botPages.activity.statusFilter}
              value={level}
              onChange={setLevel}
              options={[
                { value: "all", label: copy.activity.all },
                { value: "failed", label: copy.activity.failed },
              ]}
            />
            <SearchInput label={text.logsSearch} placeholder={text.logsSearch} onSearch={setQ} />
          </>
        }
      />
      <RunList
        pages={pages}
        empty={q || level === "failed" ? copy.activity.noMatch : text.logsEmpty}
        row={(entry) => <LogRow key={entry.id} botId={botId} entry={entry} />}
      />
    </Panel>
  );
}
