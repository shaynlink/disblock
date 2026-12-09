import { describe, expect, it } from "vite-plus/test";
import type { CommandTarget } from "../../types.ts";
import {
  commandsWithoutServers,
  distinctServers,
  draftsFrom,
  isServerId,
  targetsChanged,
  targetsPayload,
} from "./commandTargets.ts";

const SERVER_A = "400000000000000001";
const SERVER_B = "400000000000000002";

const targets: CommandTarget[] = [
  { kind: "chat_input", name: "admin", targetable: true, guild_ids: [SERVER_A] },
  { kind: "chat_input", name: "help", targetable: false, guild_ids: [] },
  { kind: "user", name: "admin", targetable: true, guild_ids: [] },
];

describe("command targets", () => {
  it("starts each command from where it is registered", () => {
    expect(draftsFrom(targets)).toEqual({
      "chat_input:admin": { mode: "servers", guildIds: [SERVER_A] },
      "chat_input:help": { mode: "global", guildIds: [] },
      "user:admin": { mode: "global", guildIds: [] },
    });
    expect(targetsChanged(targets, draftsFrom(targets))).toBe(false);
  });

  it("sends only the commands Discord accepts as server commands", () => {
    const drafts = draftsFrom(targets);
    drafts["user:admin"] = { mode: "servers", guildIds: [SERVER_B, SERVER_A] };
    // Switching back to global keeps the picked servers out of the request.
    drafts["chat_input:admin"] = { mode: "global", guildIds: [SERVER_A] };
    expect(targetsPayload(targets, drafts)).toEqual([
      { kind: "chat_input", name: "admin", guild_ids: [] },
      { kind: "user", name: "admin", guild_ids: [SERVER_B, SERVER_A] },
    ]);
    expect(targetsChanged(targets, drafts)).toBe(true);
    expect(distinctServers(drafts)).toBe(2);
  });

  it("ignores the order servers were picked in", () => {
    const registered: CommandTarget[] = [
      { kind: "chat_input", name: "admin", targetable: true, guild_ids: [SERVER_A, SERVER_B] },
    ];
    expect(
      targetsChanged(registered, {
        "chat_input:admin": { mode: "servers", guildIds: [SERVER_B, SERVER_A] },
      }),
    ).toBe(false);
  });

  it("flags commands set to servers without any server", () => {
    const drafts = draftsFrom(targets);
    drafts["user:admin"] = { mode: "servers", guildIds: [] };
    expect(commandsWithoutServers(targets, drafts).map((target) => target.kind)).toEqual(["user"]);
  });

  it("accepts only Discord server ids", () => {
    expect(isServerId(SERVER_A)).toBe(true);
    expect(isServerId("12345")).toBe(false);
    expect(isServerId("040000000000000001")).toBe(false);
    expect(isServerId("4000000000000000a1")).toBe(false);
  });
});
