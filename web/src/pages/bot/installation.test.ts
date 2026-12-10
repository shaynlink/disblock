import { describe, expect, it } from "vite-plus/test";
import { installationRows, toggled } from "./installation.ts";

describe("installation rows", () => {
  it("locks a context the live commands need", () => {
    const rows = installationRows({
      application: { guild_install: true, user_install: true },
      required: { guild_install: false, user_install: true },
    });
    expect(rows).toEqual([
      {
        key: "guild_install",
        enabled: true,
        required: false,
        canChange: true,
        missing: false,
      },
      { key: "user_install", enabled: true, required: true, canChange: false, missing: false },
    ]);
  });

  it("never turns off the last context", () => {
    const [guild, user] = installationRows({
      application: { guild_install: true, user_install: false },
      required: { guild_install: false, user_install: false },
    });
    expect(guild.canChange).toBe(false);
    expect(user.canChange).toBe(true);
  });

  it("flags a context the live commands need but the application refuses", () => {
    const [, user] = installationRows({
      application: { guild_install: true, user_install: false },
      required: { guild_install: true, user_install: true },
    });
    expect(user).toMatchObject({ missing: true, canChange: true });
  });

  it("switches one context and keeps the other", () => {
    expect(toggled({ guild_install: true, user_install: false }, "user_install", true)).toEqual({
      guild_install: true,
      user_install: true,
    });
  });
});
