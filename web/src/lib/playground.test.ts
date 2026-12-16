import { describe, expect, it } from "vite-plus/test";
import {
  EMPTY_MEMORY,
  type PlaygroundFields,
  commandName,
  fieldNumber,
  runPlayground,
} from "./playground.ts";

const FIELDS: PlaygroundFields = {
  command: "daily",
  coins: "50",
  bonus: "10",
  threshold: "100",
  role: "Regular",
  announce: "{user} reached {member:coins}!",
  reply: "You have {member:coins} coins.",
};

describe("landing playground", () => {
  it("remembers the member's coins from one run to the next", () => {
    const first = runPlayground(["coins", "reply"], FIELDS, "Alex", EMPTY_MEMORY, () => 0);
    expect(first.outputs).toEqual([{ kind: "reply", text: "You have 50 coins." }]);
    const second = runPlayground(["coins", "reply"], FIELDS, "Alex", first.memory, () => 0);
    expect(second.outputs).toEqual([{ kind: "reply", text: "You have 100 coins." }]);
    expect(EMPTY_MEMORY).toEqual({ coins: 0, hasRole: false });
  });

  it("gives the role once, when the condition first holds", () => {
    const steps = ["coins", "role"] as const;
    const first = runPlayground(steps, FIELDS, "Alex", EMPTY_MEMORY, () => 0);
    expect(first.outputs).toEqual([]);
    const second = runPlayground(steps, FIELDS, "Alex", first.memory, () => 0);
    expect(second.outputs).toEqual([{ kind: "role", text: "Regular" }]);
    expect(runPlayground(steps, FIELDS, "Alex", second.memory, () => 0).outputs).toEqual([]);
  });

  it("runs the blocks in program order, whatever order they were snapped in", () => {
    const run = runPlayground(
      ["reply", "announce", "bonus", "coins"],
      FIELDS,
      "Alex",
      EMPTY_MEMORY,
      () => 0.999,
    );
    expect(run.memory.coins).toBe(60);
    expect(run.outputs.map((output) => output.text)).toEqual([
      "@Alex reached 60!",
      "You have 60 coins.",
    ]);
  });

  it("copes with empty and invalid fields", () => {
    expect(fieldNumber("")).toBe(0);
    expect(fieldNumber("-4")).toBe(0);
    expect(fieldNumber("99999999999")).toBe(1_000_000);
    expect(commandName("My Command!")).toBe("my-command");
    expect(
      runPlayground(["reply"], { ...FIELDS, reply: "  " }, "Alex", EMPTY_MEMORY, () => 0).outputs,
    ).toEqual([]);
  });
});
