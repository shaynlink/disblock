import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Navigate, useParams, useSearchParams } from "react-router";
import { EnvironmentPicker, TestDataNotice } from "../../components/EnvironmentPicker.tsx";
import { Button, PageHeader, TabNav } from "../../components/ui.tsx";
import { useI18n } from "../../lib/useI18n.ts";
import { AnalyticsOverview } from "./analytics/AnalyticsOverview.tsx";
import { LogsSection } from "./analytics/LogsSection.tsx";
import { MonitoringSection } from "./analytics/MonitoringSection.tsx";
import { TracesSection } from "./analytics/TracesSection.tsx";
import { useBot } from "./context.ts";
import { useEnvironmentSelection } from "./useEnvironmentSelection.ts";

const SECTIONS = {
  logs: LogsSection,
  traces: TracesSection,
  monitoring: MonitoringSection,
};

function isSection(section: string): section is keyof typeof SECTIONS {
  return Object.hasOwn(SECTIONS, section);
}

/** Everything a bot's runs tell: figures over time, its log, the trace of each run, its health. */
export function AnalyticsPage() {
  const { copy } = useI18n();
  const text = copy.botPages.analytics;
  const { bot } = useBot();
  const { section } = useParams();
  const [searchParams] = useSearchParams();
  const { environment, slugs, setEnvironment } = useEnvironmentSelection(bot.id);
  const [refresh, setRefresh] = useState(0);
  const base = `/bots/${bot.id}/analytics`;

  if (section !== undefined && !isSection(section)) {
    return <Navigate to={base} replace />;
  }
  const Section = section ? SECTIONS[section] : AnalyticsOverview;
  // The other sections open on the same environment and range.
  const search = searchParams.size > 0 ? `?${searchParams}` : "";

  return (
    <div>
      <PageHeader
        title={text.title}
        description={text.description}
        action={
          <>
            <EnvironmentPicker slugs={slugs} value={environment} onChange={setEnvironment} />
            <Button variant="outline" size="sm" onClick={() => setRefresh(refresh + 1)}>
              <RefreshCw />
              {copy.botPages.refresh}
            </Button>
          </>
        }
      />
      <TabNav
        label={text.tabsLabel}
        items={[
          { to: `${base}${search}`, label: copy.nav.overview, end: true },
          { to: `${base}/logs${search}`, label: text.logs },
          { to: `${base}/traces${search}`, label: text.traces },
          { to: `${base}/monitoring${search}`, label: text.monitoring },
        ]}
      />
      <div className="grid gap-6">
        <TestDataNotice environment={environment} />
        <Section botId={bot.id} environment={environment} refresh={refresh} />
      </div>
    </div>
  );
}
