import {
  type PermissionKey,
  fromBitfield,
  parseBitfield,
  permissionValue,
} from "../../discord/permissions.ts";
import { decodeSnowflake } from "../../discord/snowflake.ts";
import type { BotServer } from "../../types.ts";

export type ServerSort = "members" | "runs" | "name";

/** The servers whose name holds `query`, whatever its case, or whose ID it is part of. */
export function filterServers(servers: readonly BotServer[], query: string): BotServer[] {
  const wanted = query.trim().toLowerCase();
  return servers.filter(
    (server) => server.name.toLowerCase().includes(wanted) || server.id.includes(wanted),
  );
}

/** Largest or busiest first, or by name in the reader's alphabet, which also settles ties. */
export function sortServers(
  servers: readonly BotServer[],
  sort: ServerSort,
  locale: string,
): BotServer[] {
  const { compare } = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  const size = (server: BotServer) => {
    switch (sort) {
      case "members":
        return server.members ?? -1;
      case "runs":
        return server.runs;
      case "name":
        return 0;
    }
  };
  return servers.toSorted((a, b) => size(b) - size(a) || compare(a.name, b.name));
}

/** Someone in two servers counts twice: Discord only gives each server's count. */
export function serverTotals(servers: readonly BotServer[]): {
  members: number;
  online: number;
  runs: number;
} {
  return servers.reduce(
    (totals, server) => ({
      members: totals.members + (server.members ?? 0),
      online: totals.online + (server.online ?? 0),
      runs: totals.runs + server.runs,
    }),
    { members: 0, online: 0, runs: 0 },
  );
}

export function serverIconUrl({ id, icon }: Pick<BotServer, "id" | "icon">): string | null {
  return icon && `https://cdn.discordapp.com/icons/${id}/${icon}.webp?size=80`;
}

/** The first letter of the first two words, as Discord draws a server without an icon. */
export function serverInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => String.fromCodePoint(word.codePointAt(0)!).toUpperCase())
    .join("");
}

/** A server's ID holds when it was created. */
export function serverCreatedAt(id: string): Date | null {
  const decoded = decodeSnowflake(id);
  return decoded && new Date(decoded.timestampMs);
}

const ADMINISTRATOR = permissionValue("ADMINISTRATOR");

/** What the bot may do in a server. An administrator may do everything: the rest is left out. */
export function serverPermissions({ permissions }: Pick<BotServer, "permissions">): {
  administrator: boolean;
  held: PermissionKey[];
} {
  const bits = parseBitfield(permissions) ?? 0n;
  const administrator = (bits & ADMINISTRATOR) !== 0n;
  return { administrator, held: administrator ? ["ADMINISTRATOR"] : fromBitfield(bits) };
}

/** The permissions of `required` the bot does not have in a server. */
export function missingPermissions(
  { permissions }: Pick<BotServer, "permissions">,
  required: bigint,
): PermissionKey[] {
  const bits = parseBitfield(permissions) ?? 0n;
  return (bits & ADMINISTRATOR) !== 0n ? [] : fromBitfield(required & ~bits);
}

/** A role's color as CSS; `null` for a role without one. */
export function roleColor(color: number): string | null {
  return color === 0 ? null : `#${color.toString(16).padStart(6, "0")}`;
}
