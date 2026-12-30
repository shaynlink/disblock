import { describe, expect, it } from "vite-plus/test";
import serverTriggers from "../../../crates/program/src/compile/triggers.rs?raw";
import { loggedTriggerName } from "./triggerNames.ts";
import { sayIn } from "../lib/say.ts";

const loggedTriggerFr = (label: string) => loggedTriggerName(label, "fr", sayIn("fr"));

/** The labels without details the server writes in execution logs. */
const SERVER_LABELS = [
  ...serverTriggers.matchAll(/TriggerKind::\w+,\s*"([^"]+)"\.to_owned\(\)/g),
].map(([, label]) => label!);

describe("loggedTriggerName", () => {
  it("knows every label the server writes", () => {
    expect(SERVER_LABELS.length).toBeGreaterThan(15);
    expect(SERVER_LABELS.filter((label) => loggedTriggerFr(label) === label)).toEqual([]);
  });

  it("translates around what the owner named", () => {
    const labels: [string, string][] = [
      ["/ticket open", "/ticket open"],
      ['button "close"', "bouton « close »"],
      ['select menu "roles"', "menu de choix « roles »"],
      ['modal "report"', "formulaire « report »"],
      ['user menu "Report"', "menu de membre « Report »"],
      ['message menu "Pin"', "menu de message « Pin »"],
      ['webhook "orders"', "webhook « orders »"],
      ['custom event "level_up"', "événement personnalisé « level_up »"],
      ['message contains "hello"', "message contenant « hello »"],
      ["reaction added", "réaction ajoutée"],
      ["reaction removed 👍 on 42", "réaction retirée 👍 sur 42"],
      ["every 5 minutes", "intervalle de 5 minutes"],
      ["at 1800000000", "date Unix 1800000000"],
      ["AutoMod rule 12", "règle AutoMod 12"],
      ["AutoMod execution", "AutoMod agit"],
      ["scheduled event create", "événement programmé créé"],
      ["server emojis updated", "emojis du serveur modifiés"],
    ];
    for (const [label, french] of labels) {
      expect(loggedTriggerFr(label)).toBe(french);
    }
  });
});
