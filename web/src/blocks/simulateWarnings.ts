/** Warnings of members in the simulator: each run starts from those the last one left. */
import { say } from "./wording.ts";

export interface SimWarning {
  number: number;
  /** Empty when the bot gave the warning, because of what the member did. */
  moderatorId: string;
  reason: string;
  /** Unix timestamp. */
  createdAt: number;
}

/** The warnings of each member, by ID, oldest first. */
export type SimWarnings = Record<string, SimWarning[]>;

const MAX_WARNINGS_PER_MEMBER = 100;
const MAX_REASON_LENGTH = 512;

/** The ID in a mention, or the text itself. */
export function warnedMember(rendered: string): string {
  return /^<@!?(\d+)>$/.exec(rendered.trim())?.[1] ?? rendered.trim();
}

/** The warnings of the member with one more, or why the bot refuses it. */
export function withWarning(
  warnings: readonly SimWarning[],
  { reason, ...given }: Omit<SimWarning, "number">,
): SimWarning[] | string {
  if (warnings.length >= MAX_WARNINGS_PER_MEMBER) {
    return say(
      "A member can have at most {max} warnings on a server.",
      "Un membre peut avoir au plus {max} avertissements sur un serveur.",
      { max: MAX_WARNINGS_PER_MEMBER },
    );
  }
  const number = (warnings.at(-1)?.number ?? 0) + 1;
  return [
    ...warnings,
    { number, ...given, reason: reason.trim() ? reason.slice(0, MAX_REASON_LENGTH) : "" },
  ];
}

/** The line that the bot shows for a warning. */
export function warningLine({ number, moderatorId, reason, createdAt }: SimWarning): string {
  return [
    `**#${number}**`,
    `<t:${createdAt}:d>`,
    ...(moderatorId ? [`<@${moderatorId}>`] : []),
    ...(reason ? [reason.trim().split(/\s+/).join(" ")] : []),
  ].join(" · ");
}

/** What the bot gives to read or filter a warning. */
export function warningDetails({ number, moderatorId, reason, createdAt }: SimWarning) {
  return { number, reason, moderator_id: moderatorId || null, timestamp: createdAt };
}
