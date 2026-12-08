import { describe, expect, it } from "vite-plus/test";
import {
  DISCORD_EPOCH,
  dateToSnowflake,
  decodeSnowflake,
  discordTimestampToken,
  extractSnowflakes,
} from "./snowflake.ts";

describe("Discord snowflake decoder", () => {
  it("decodes Discord's documentation test vector 175928847299117063", () => {
    const decoded = decodeSnowflake("175928847299117063");
    expect(decoded).toEqual({
      id: "175928847299117063",
      timestampMs: 1462015105796,
      unixSeconds: 1462015105,
      isoUtc: "2016-04-30T11:18:25.796Z",
      workerId: 1,
      processId: 0,
      increment: 7,
    });
    expect(discordTimestampToken(decoded!.unixSeconds, "F")).toBe("<t:1462015105:F>");
  });

  it("handles uint64 boundaries and invalid inputs", () => {
    expect(decodeSnowflake("0")).toEqual({
      id: "0",
      timestampMs: Number(DISCORD_EPOCH),
      unixSeconds: 1420070400,
      isoUtc: "2015-01-01T00:00:00.000Z",
      workerId: 0,
      processId: 0,
      increment: 0,
    });
    expect(decodeSnowflake("18446744073709551615")).not.toBeNull();
    expect(decodeSnowflake("18446744073709551616")).toBeNull();
    expect(decodeSnowflake("-1")).toBeNull();
    expect(decodeSnowflake("abc")).toBeNull();
  });

  it("extracts IDs from mentions and Discord message links", () => {
    expect(extractSnowflakes("<@!175928847299117063>")).toMatchObject([
      { kind: "user", raw: "175928847299117063" },
    ]);
    expect(extractSnowflakes("<@&175928847299117063>")).toMatchObject([
      { kind: "role", raw: "175928847299117063" },
    ]);
    expect(extractSnowflakes("<#175928847299117063>")).toMatchObject([
      { kind: "channel", raw: "175928847299117063" },
    ]);
    expect(extractSnowflakes("<a:party:175928847299117063>")).toMatchObject([
      { kind: "emoji", raw: "175928847299117063" },
    ]);
    expect(extractSnowflakes("</warn:175928847299117063>")).toMatchObject([
      { kind: "command", raw: "175928847299117063" },
    ]);

    const link = extractSnowflakes(
      "https://canary.discord.com/channels/111111111111111111/222222222222222222/333333333333333333",
    );
    expect(link.map((entry) => [entry.kind, entry.raw])).toEqual([
      ["guild", "111111111111111111"],
      ["channel", "222222222222222222"],
      ["message", "333333333333333333"],
    ]);

    const dmLink = extractSnowflakes(
      "https://discord.com/channels/@me/222222222222222222/333333333333333333",
    );
    expect(dmLink.map((entry) => [entry.kind, entry.raw])).toEqual([
      ["channel", "222222222222222222"],
      ["message", "333333333333333333"],
    ]);
  });

  it("converts a date into the smallest snowflake at or after it", () => {
    expect(dateToSnowflake(new Date("2015-01-01T00:00:00.000Z"))).toBe("0");
    expect(dateToSnowflake(new Date("2014-12-31T23:59:59.999Z"))).toBeNull();
    const id = dateToSnowflake(new Date("2016-04-30T11:18:25.796Z"));
    expect(id).toBe("175928847298985984");
    expect(decodeSnowflake(id!)?.isoUtc).toBe("2016-04-30T11:18:25.796Z");
  });
});
