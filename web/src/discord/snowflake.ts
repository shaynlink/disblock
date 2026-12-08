/** Discord's epoch in milliseconds: 2015-01-01T00:00:00.000Z. */
export const DISCORD_EPOCH = 1_420_070_400_000n;
const MAX_UINT64 = 0xffff_ffff_ffff_ffffn;
const MAX_TIMESTAMP_DELTA = (1n << 42n) - 1n;

export type DiscordTimestampStyle = "R" | "F" | "f" | "D" | "d" | "T" | "t";

/** Builds a Discord native dynamic timestamp token (`<t:UNIX:STYLE>`). */
export function discordTimestampToken(
  unixSeconds: number,
  style: DiscordTimestampStyle = "R",
): string {
  return `<t:${Math.floor(unixSeconds)}:${style}>`;
}

export type SnowflakeSourceKind =
  | "id"
  | "user"
  | "role"
  | "channel"
  | "emoji"
  | "command"
  | "guild"
  | "message";

export interface DecodedSnowflake {
  id: string;
  timestampMs: number;
  unixSeconds: number;
  isoUtc: string;
  workerId: number;
  processId: number;
  increment: number;
}

export interface ExtractedSnowflake {
  kind: SnowflakeSourceKind;
  raw: string;
  decoded: DecodedSnowflake;
}

/** Decodes a Discord snowflake string with `BigInt`, or returns null if outside uint64. */
export function decodeSnowflake(raw: string): DecodedSnowflake | null {
  const trimmed = raw.trim();
  if (!/^\d{1,20}$/.test(trimmed)) {
    return null;
  }
  const value = BigInt(trimmed);
  if (value < 0n || value > MAX_UINT64) {
    return null;
  }
  const timestampMs = Number((value >> 22n) + DISCORD_EPOCH);
  return {
    id: value.toString(),
    timestampMs,
    unixSeconds: Math.floor(timestampMs / 1000),
    isoUtc: new Date(timestampMs).toISOString(),
    workerId: Number((value & 0x3e_0000n) >> 17n),
    processId: Number((value & 0x1_f000n) >> 12n),
    increment: Number(value & 0xfffn),
  };
}

/** Smallest Discord snowflake created at or after `date`, or null before Discord's epoch. */
export function dateToSnowflake(date: Date): string | null {
  const time = date.getTime();
  if (!Number.isFinite(time)) {
    return null;
  }
  const ms = BigInt(Math.floor(time));
  if (ms < DISCORD_EPOCH) {
    return null;
  }
  const delta = ms - DISCORD_EPOCH;
  if (delta > MAX_TIMESTAMP_DELTA) {
    return null;
  }
  return (delta << 22n).toString();
}

const MESSAGE_LINK_RE =
  /https?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/channels\/(@me|\d{17,20})\/(\d{17,20})(?:\/(\d{17,20}))?/gi;
const MENTION_RE = /<(@!?|@&|#|a?:[\w~]{2,32}:|\/[\w -]{1,32}:)(\d{17,20})>/g;
const STANDALONE_ID_RE = /^\d{1,20}$/;
const INLINE_SNOWFLAKE_RE = /\b(\d{17,20})\b/g;

function pushDecoded(
  list: ExtractedSnowflake[],
  seen: Set<string>,
  kind: SnowflakeSourceKind,
  rawId: string,
): void {
  const decoded = decodeSnowflake(rawId);
  if (!decoded) {
    return;
  }
  const key = `${kind}:${decoded.id}`;
  if (seen.has(key)) {
    return;
  }
  seen.add(key);
  list.push({ kind, raw: decoded.id, decoded });
}

/**
 * Extracts and decodes every snowflake from a raw ID, a user/role/channel/emoji/command
 * mention, or a Discord message/channel URL.
 */
export function extractSnowflakes(input: string): ExtractedSnowflake[] {
  const trimmed = input.trim();
  if (!trimmed) {
    return [];
  }

  const results: ExtractedSnowflake[] = [];
  const seen = new Set<string>();

  if (STANDALONE_ID_RE.test(trimmed)) {
    pushDecoded(results, seen, "id", trimmed);
    return results;
  }

  let remainder = trimmed;

  remainder = remainder.replace(
    MESSAGE_LINK_RE,
    (_full, guild: string, channel: string, message?: string) => {
      if (guild !== "@me") {
        pushDecoded(results, seen, "guild", guild);
      }
      pushDecoded(results, seen, "channel", channel);
      if (message) {
        pushDecoded(results, seen, "message", message);
      }
      return " ";
    },
  );

  remainder = remainder.replace(MENTION_RE, (_full, prefix: string, id: string) => {
    const kind: SnowflakeSourceKind =
      prefix === "@&"
        ? "role"
        : prefix === "#"
          ? "channel"
          : prefix.startsWith("/")
            ? "command"
            : prefix.includes(":")
              ? "emoji"
              : "user";
    pushDecoded(results, seen, kind, id);
    return " ";
  });

  for (const match of remainder.matchAll(INLINE_SNOWFLAKE_RE)) {
    pushDecoded(results, seen, "id", match[1]!);
  }

  return results;
}
