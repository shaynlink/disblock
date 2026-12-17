import { Navigate } from "react-router";
import { TopBar } from "../components/AppChrome.tsx";
import { cloudCopy } from "../components/cloud/copy.ts";
import { MediaLibrary } from "../components/cloud/MediaLibrary.tsx";
import { PageHeader } from "../components/ui.tsx";
import { useUser } from "../lib/session.ts";
import { useI18n } from "../lib/useI18n.ts";

export function CloudPage() {
  const { locale } = useI18n();
  const copy = cloudCopy(locale);
  const user = useUser();

  if (!user?.cloud) {
    return <Navigate to="/" replace />;
  }
  return (
    <>
      <TopBar crumbs={[{ label: copy.title }]} />
      <PageHeader title={copy.title} description={copy.description} />
      <MediaLibrary />
    </>
  );
}
