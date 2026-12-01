import { describe, expect, it } from "vite-plus/test";
import type { Program } from "../types.ts";
import { type BotTestScenario, evaluateScenario } from "./testScenarios.ts";

const SAMPLE_PROGRAM: Program = {
  handlers: [
    {
      trigger: { type: "slash_command", name: "xp", description: "Give XP", options: [] },
      actions: [
        {
          type: "change_variable",
          scope: "member",
          name: "xp",
          by: { type: "number", value: 10 },
        },
        {
          type: "reply",
          content: "Granted +10 XP to {user.name} (total {member:xp})",
          ephemeral: true,
        },
      ],
    },
  ],
};

describe("testScenarios", () => {
  it("passes assertions matching response text and variable writes, and reports failures clearly", () => {
    const passing: BotTestScenario = {
      id: "s1",
      name: "XP increment works",
      triggerIndex: 0,
      triggerLabel: "/xp",
      input: {
        userName: "alice",
        userId: "1",
        channelId: "2",
        channelName: "general",
        roleIds: [],
        options: {},
        variables: { "member:xp": 5 },
      },
      assertion: {
        expectNoError: true,
        responseContains: "total 15",
        minActions: 1,
        expectedVar: { key: "member:xp", value: "15" },
      },
    };

    const ok = evaluateScenario(SAMPLE_PROGRAM, passing);
    expect(ok.passed).toBe(true);
    expect(ok.reasons).toEqual([]);

    const failing: BotTestScenario = {
      ...passing,
      id: "s2",
      assertion: {
        expectNoError: true,
        responseContains: "nonexistent text",
        expectedVar: { key: "member:xp", value: "99" },
      },
    };

    const bad = evaluateScenario(SAMPLE_PROGRAM, failing);
    expect(bad.passed).toBe(false);
    expect(bad.reasons).toHaveLength(2);
  });
});
