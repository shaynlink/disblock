import { describe, expect, it } from "vite-plus/test";
import type { BotServer } from "../../types.ts";
import {
  filterServers,
  missingPermissions,
  roleColor,
  serverCreatedAt,
  serverIconUrl,
  serverInitials,
  serverPermissions,
  serverTotals,
  sortServers,
} from "./servers.ts";

function server(id: string, name: string, members: number | null, runs = 0): BotServer {
  return { id, name, icon: null, members, online: members && 1, permissions: "0", runs };
}

const SERVERS = [
  server("111222333444555666", "zebra Club", 10, 4),
  server("111222333444555777", "Élan", null),
  server("111222333444555888", "Atelier", 10),
  server("111222333444555999", "Big place", 900),
];

const names = (servers: BotServer[]) => servers.map(({ name }) => name);

describe("the servers of a bot", () => {
  it("are found by name or ID", () => {
    expect(names(filterServers(SERVERS, " ZEBRA "))).toEqual(["zebra Club"]);
    expect(names(filterServers(SERVERS, "555888"))).toEqual(["Atelier"]);
    expect(filterServers(SERVERS, "")).toHaveLength(4);
  });

  it("are sorted by size, by runs, or by name in the reader's alphabet", () => {
    expect(names(sortServers(SERVERS, "members", "en"))).toEqual([
      "Big place",
      "Atelier",
      "zebra Club",
      "Élan",
    ]);
    expect(names(sortServers(SERVERS, "runs", "en"))[0]).toBe("zebra Club");
    expect(names(sortServers(SERVERS, "name", "fr"))).toEqual([
      "Atelier",
      "Big place",
      "Élan",
      "zebra Club",
    ]);
  });

  it("add up the counts Discord gave", () => {
    expect(serverTotals(SERVERS)).toEqual({ members: 920, online: 3, runs: 4 });
  });

  it("show their icon, or else their initials", () => {
    expect(serverIconUrl({ id: "1", icon: "a_hash" })).toBe(
      "https://cdn.discordapp.com/icons/1/a_hash.webp?size=80",
    );
    expect(serverIconUrl({ id: "1", icon: null })).toBeNull();
    expect(serverInitials("  the  big club ")).toBe("TB");
    expect(serverInitials("🎮 zone")).toBe("🎮Z");
  });

  it("say what the bot may do there, and what it lacks", () => {
    const writer = { permissions: "3072" };
    expect(serverPermissions(writer)).toEqual({
      administrator: false,
      held: ["VIEW_CHANNEL", "SEND_MESSAGES"],
    });
    expect(missingPermissions(writer, 0b1100_0000_0000n | 4n)).toEqual(["BAN_MEMBERS"]);
    const administrator = { permissions: "3080" };
    expect(serverPermissions(administrator)).toEqual({
      administrator: true,
      held: ["ADMINISTRATOR"],
    });
    expect(missingPermissions(administrator, 4n)).toEqual([]);
  });

  it("draw a role in its color, if it has one", () => {
    expect(roleColor(0x00aaff)).toBe("#00aaff");
    expect(roleColor(0)).toBeNull();
  });

  it("tell when they were created", () => {
    expect(serverCreatedAt("175928847299117063")?.toISOString()).toBe("2016-04-30T11:18:25.796Z");
  });
});
