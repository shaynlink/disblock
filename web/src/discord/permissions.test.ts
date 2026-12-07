import { describe, expect, it } from "vite-plus/test";
import {
  DISBLOCK_BOT_PERMISSIONS,
  PERMISSION_FLAGS,
  fromBitfield,
  inviteUrl,
  parseBitfield,
  toBitfield,
  unknownBits,
} from "./permissions.ts";

describe("Discord permissions", () => {
  it("gives every flag its own bit", () => {
    const bits = PERMISSION_FLAGS.map((permission) => permission.bit);
    expect(new Set(bits).size).toBe(bits.length);
    expect(new Set(PERMISSION_FLAGS.map((permission) => permission.key)).size).toBe(bits.length);
  });

  it("turns permissions into Discord's integer and back", () => {
    expect(toBitfield(["ADMINISTRATOR"])).toBe(8n);
    expect(toBitfield(["SEND_MESSAGES", "EMBED_LINKS"])).toBe(18432n);
    expect(fromBitfield(18432n)).toEqual(["SEND_MESSAGES", "EMBED_LINKS"]);
    expect(fromBitfield(toBitfield(["PIN_MESSAGES"]))).toEqual(["PIN_MESSAGES"]);
    expect(DISBLOCK_BOT_PERMISSIONS).toBe(268504128n);
  });

  it("reads typed integers and reports unknown bits", () => {
    expect(parseBitfield(" 2048 ")).toBe(2048n);
    expect(parseBitfield("-1")).toBeNull();
    expect(parseBitfield("12abc")).toBeNull();
    expect(unknownBits((1n << 47n) | 8n)).toBe(1n << 47n);
  });

  it("builds invite links with scopes and an optional server", () => {
    const url = new URL(
      inviteUrl({ clientId: "123456789012345678", permissions: 2048n, guildId: "42" }),
    );
    expect(url.origin + url.pathname).toBe("https://discord.com/oauth2/authorize");
    expect(url.searchParams.get("scope")).toBe("bot applications.commands");
    expect(url.searchParams.get("permissions")).toBe("2048");
    expect(url.searchParams.get("guild_id")).toBe("42");

    const commandsOnly = new URL(
      inviteUrl({ clientId: "1", permissions: 2048n, scopes: ["applications.commands"] }),
    );
    expect(commandsOnly.searchParams.has("permissions")).toBe(false);
  });
});
