import { Navigate, useParams } from "react-router";
import { PageHeader, TabNav } from "../../components/ui.tsx";
import { useI18n } from "../../lib/useI18n.ts";
import { useBot } from "./context.ts";
import { DiscordSettings } from "./settings/DiscordSettings.tsx";
import { GeneralSettings } from "./settings/GeneralSettings.tsx";
import { IntegrationsSettings } from "./settings/IntegrationsSettings.tsx";

export function SettingsPage() {
  const { copy } = useI18n();
  const { bot } = useBot();
  const { section } = useParams();
  const text = copy.botPages.settings;
  const base = `/bots/${bot.id}/settings`;

  if (section !== undefined && section !== "discord" && section !== "integrations") {
    return <Navigate to={base} replace />;
  }

  return (
    <div>
      <PageHeader title={text.title} description={text.description} />
      <TabNav
        label={text.tabsLabel}
        items={[
          { to: base, label: text.tabs.general, end: true },
          { to: `${base}/discord`, label: text.tabs.discord },
          { to: `${base}/integrations`, label: text.tabs.integrations },
        ]}
      />
      {section === "discord" ? (
        <DiscordSettings />
      ) : section === "integrations" ? (
        <IntegrationsSettings />
      ) : (
        <GeneralSettings />
      )}
    </div>
  );
}
