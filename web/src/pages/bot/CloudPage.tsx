import { Navigate } from "react-router";
import { cloudCopy } from "../../components/cloud/copy.ts";
import { MediaLibrary } from "../../components/cloud/MediaLibrary.tsx";
import { PageHeader } from "../../components/ui.tsx";
import { useUser } from "../../lib/session.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { useBot } from "./context.ts";

export function CloudPage() {
  const { locale } = useI18n();
  const { bot } = useBot();
  const copy = cloudCopy(locale);
  const user = useUser();

  if (!user?.cloud) {
    return <Navigate to={`/bots/${bot.id}`} replace />;
  }
  return (
    <>
      <PageHeader title={copy.title} description={copy.description} />
      <MediaLibrary key={bot.id} botId={bot.id} />
    </>
  );
}
