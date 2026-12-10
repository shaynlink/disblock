import type { EnvironmentInstallation, Installation } from "../../types.ts";

export type InstallationKey = keyof Installation;

const KEYS: readonly InstallationKey[] = ["guild_install", "user_install"];

/** One installation context of an environment's application, as the page shows it. */
export interface InstallationRow {
  key: InstallationKey;
  enabled: boolean;
  /** The live version has commands of this installation type. */
  required: boolean;
  /** The server accepts the switch: never off while live commands need it, nor off for both. */
  canChange: boolean;
  /** Discord refuses the live commands until the application allows this context. */
  missing: boolean;
}

export function installationRows(state: EnvironmentInstallation): InstallationRow[] {
  return KEYS.map((key) => {
    const enabled = state.application[key];
    const required = state.required[key];
    const otherEnabled = KEYS.some((other) => other !== key && state.application[other]);
    return {
      key,
      enabled,
      required,
      canChange: !enabled || (!required && otherEnabled),
      missing: required && !enabled,
    };
  });
}

/** The settings with one context switched. */
export function toggled(
  application: Installation,
  key: InstallationKey,
  enabled: boolean,
): Installation {
  return { ...application, [key]: enabled };
}
