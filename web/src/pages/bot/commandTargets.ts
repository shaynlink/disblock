import type { CommandTarget, CommandTargetInput } from "../../types.ts";

/** Most distinct servers one environment registers commands in (`MAX_TARGET_GUILDS`). */
export const MAX_TARGET_GUILDS = 25;

export type TargetMode = "global" | "servers";

/** Where the owner wants one command registered, while they edit it. */
export interface TargetDraft {
  mode: TargetMode;
  guildIds: string[];
}

export type TargetDrafts = Record<string, TargetDraft>;

/** Identifies a command: a slash command and a menu command may share a name. */
export function targetKey(target: Pick<CommandTarget, "kind" | "name">): string {
  return `${target.kind}:${target.name}`;
}

/** Whether `raw` is a Discord server id, as the server accepts it. */
export function isServerId(raw: string): boolean {
  return /^[1-9]\d{16,19}$/.test(raw);
}

export function draftsFrom(targets: CommandTarget[]): TargetDrafts {
  return Object.fromEntries(
    targets.map((target) => [
      targetKey(target),
      {
        mode: target.guild_ids.length > 0 ? "servers" : "global",
        guildIds: [...target.guild_ids],
      } satisfies TargetDraft,
    ]),
  );
}

function selectedServers(draft: TargetDraft | undefined): string[] {
  return draft?.mode === "servers" ? draft.guildIds : [];
}

/** The body the server replaces the deployed commands' targets with. */
export function targetsPayload(
  targets: CommandTarget[],
  drafts: TargetDrafts,
): CommandTargetInput[] {
  return targets
    .filter((target) => target.targetable)
    .map((target) => ({
      kind: target.kind,
      name: target.name,
      guild_ids: selectedServers(drafts[targetKey(target)]),
    }));
}

/** Distinct servers the drafts register commands in. */
export function distinctServers(drafts: TargetDrafts): number {
  return new Set(Object.values(drafts).flatMap(selectedServers)).size;
}

/** Commands set to servers without any server chosen yet. */
export function commandsWithoutServers(
  targets: CommandTarget[],
  drafts: TargetDrafts,
): CommandTarget[] {
  return targets.filter((target) => {
    const draft = drafts[targetKey(target)];
    return target.targetable && draft?.mode === "servers" && draft.guildIds.length === 0;
  });
}

/** Whether the drafts register the commands somewhere else than `targets` do. */
export function targetsChanged(targets: CommandTarget[], drafts: TargetDrafts): boolean {
  return targetsPayload(targets, drafts).some((input) => {
    const saved = targets.find((target) => targetKey(target) === targetKey(input));
    const before = [...(saved?.guild_ids ?? [])].sort();
    const after = [...input.guild_ids].sort();
    return before.length !== after.length || before.some((id, index) => id !== after[index]);
  });
}
