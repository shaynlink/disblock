import { useI18n } from "../lib/useI18n.ts";
import { Segmented } from "./ui.tsx";

/**
 * Switches a page between the bot's environments. A bot with production only
 * has nothing to switch, so the picker stays hidden.
 */
export function EnvironmentPicker({
  slugs,
  value,
  onChange,
}: {
  slugs: readonly string[];
  value: string;
  onChange: (slug: string) => void;
}) {
  const { copy } = useI18n();
  if (slugs.length < 2) return null;
  return (
    <Segmented
      label={copy.environments.pickerLabel}
      value={value}
      onChange={onChange}
      options={slugs.map((slug) => ({ value: slug, label: copy.environments.name(slug) }))}
    />
  );
}

/** Reminds the owner that test data never reaches production. */
export function TestDataNotice({ environment }: { environment: string }) {
  const { copy } = useI18n();
  if (environment === "production") return null;
  return <p className="text-xs text-ink-muted">{copy.environments.testDataNotice}</p>;
}
