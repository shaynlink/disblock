import { type EmbedDraftSpec, isEmbedDraftSpec } from "../blocks/embedBuilder.ts";
import { type PendingComponentsSpec, isPendingComponentsSpec } from "../discord/components.ts";
import { type PendingCommandSpec, isPendingCommandSpec } from "../discord/slashCommand.ts";

/**
 * The item a visitor built with one of the public Discord tools (embed, components, or
 * slash command). Signing in does not keep a return address, so it waits in the tab's
 * session storage until the visitor opens a bot's editor from the bots page, which reads
 * `?import=<kind>` and adds it as blocks.
 */
const KEY = "disblock.pendingImport";

export type PendingImportKind = "embed" | "components" | "command";

export type PendingImport =
  | { kind: "embed"; spec: EmbedDraftSpec }
  | { kind: "components"; spec: PendingComponentsSpec }
  | { kind: "command"; spec: PendingCommandSpec };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function rememberPendingImport(entry: PendingImport): void {
  sessionStorage.setItem(KEY, JSON.stringify(entry));
}

export function pendingImport(): PendingImport | null {
  const value = sessionStorage.getItem(KEY);
  if (!value) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed)) {
      return null;
    }
    if (parsed.kind === "embed" && isEmbedDraftSpec(parsed.spec)) {
      return { kind: "embed", spec: parsed.spec };
    }
    if (parsed.kind === "components" && isPendingComponentsSpec(parsed.spec)) {
      return { kind: "components", spec: parsed.spec };
    }
    if (parsed.kind === "command" && isPendingCommandSpec(parsed.spec)) {
      return { kind: "command", spec: parsed.spec };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearPendingImport(): void {
  sessionStorage.removeItem(KEY);
}
