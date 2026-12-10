import { Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.ts";
import { Tag } from "../../components/Tag.tsx";
import { Notice, Switch } from "../../components/ui.tsx";
import { useI18n } from "../../lib/useI18n.ts";
import type { EnvironmentInstallation } from "../../types.ts";
import { installationRows, toggled, type InstallationKey } from "./installation.ts";

/**
 * Where an environment's Discord application can be installed: in servers,
 * by users, or both. Discord only registers commands whose installation type
 * the application allows.
 */
export function InstallationSection({
  botId,
  slug,
  deployedVersionId,
}: {
  botId: string;
  slug: string;
  deployedVersionId: number | null;
}) {
  const { copy: appCopy } = useI18n();
  const copy = appCopy.environments;
  const [state, setState] = useState<EnvironmentInstallation | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setState(await api.environmentInstallation(botId, slug));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.loadInstallationFailed);
    } finally {
      setLoading(false);
    }
  }, [botId, slug, copy.loadInstallationFailed]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, deployedVersionId]);

  const change = async (key: InstallationKey, enabled: boolean) => {
    if (!state) return;
    setSaving(true);
    setError(null);
    try {
      setState(
        await api.setEnvironmentInstallation(botId, slug, toggled(state.application, key, enabled)),
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.installationFailed);
    } finally {
      setSaving(false);
    }
  };

  const labels: Record<InstallationKey, { label: string; hint: string; missing: string }> = {
    guild_install: {
      label: copy.guildInstallLabel,
      hint: copy.guildInstallHint,
      missing: copy.guildInstallMissing,
    },
    user_install: {
      label: copy.userInstallLabel,
      hint: copy.userInstallHint,
      missing: copy.userInstallMissing,
    },
  };
  const rows = state ? installationRows(state) : [];

  return (
    <section className="space-y-2 border-t pt-4">
      <div className="flex items-center gap-2">
        <Download className="size-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold">{copy.installationTitle}</h3>
      </div>
      <p className="text-xs text-muted-foreground">{copy.installationIntro}</p>
      {error && <Notice tone="danger">{error}</Notice>}
      {rows
        .filter((row) => row.missing)
        .map((row) => (
          <Notice key={row.key} tone="warning">
            {labels[row.key].missing}
          </Notice>
        ))}
      {loading && !state ? (
        <p className="text-sm text-muted-foreground">{copy.installationLoading}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {rows.map((row) => (
            <li key={row.key} className="flex items-start justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {labels[row.key].label}
                  {row.required && <Tag tone="accent">{copy.installationInUse}</Tag>}
                </div>
                <p className="text-xs text-muted-foreground">{labels[row.key].hint}</p>
              </div>
              <Switch
                label={labels[row.key].label}
                checked={row.enabled}
                disabled={saving || !row.canChange}
                onChange={(enabled) => void change(row.key, enabled)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
