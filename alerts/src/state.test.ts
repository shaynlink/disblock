import assert from "node:assert/strict";
import { test } from "node:test";

import { slackPayload } from "./slack.ts";
import { emptyState, reconcile } from "./state.ts";
import type { Message, Outcome, State } from "./state.ts";
import type { Alert, Check, Occurrence } from "./types.ts";

const MINUTE = 60_000;
const check = (name: string): Check => ({ name, label: name, link: "", run: async () => null });
const alert = (change: Partial<Alert> = {}): Alert => ({
  key: "fly:memory",
  severity: "warning",
  title: "Mémoire",
  detail: "85 %",
  link: "https://example.com",
  ...change,
});
const ok = (alerts: Alert[], occurrences: Occurrence[] = []): Outcome => ({
  check: check("fly"),
  result: { alerts, occurrences, summary: "ok" },
});
const failed: Outcome = { check: check("fly"), error: "code 401" };

/** Runs the outcomes five minutes apart, and lists the messages of each run. */
function replay(runs: Outcome[], start: State | null = emptyState(), step = 5 * MINUTE) {
  let state = start;
  const sent: string[][] = [];
  runs.forEach((outcome, i) => {
    const next = reconcile(state, [outcome], (i + 1) * step);
    state = next.state;
    sent.push(next.messages.map(describe));
  });
  return { state, sent };
}

function describe(message: Message): string {
  if (message.kind === "started") {
    return "started";
  }
  return message.kind === "occurrence"
    ? `occurrence ${message.occurrence.id}`
    : `${message.kind} ${message.alert.key}`;
}

test("an alert is announced once, then resolved once", () => {
  const { sent, state } = replay([ok([alert()]), ok([alert()]), ok([]), ok([])]);
  assert.deepEqual(sent, [["opened fly:memory"], [], ["resolved fly:memory"], []]);
  assert.deepEqual(state?.open, {});
});

test("a brief problem stays silent when the alert waits for more runs", () => {
  const slow = alert({ after: 2 });
  assert.deepEqual(replay([ok([slow]), ok([])]).sent, [[], []]);
  assert.deepEqual(replay([ok([slow]), ok([slow])]).sent, [[], ["opened fly:memory"]]);
});

test("getting critical is announced, and critical alerts are repeated every six hours", () => {
  const critical = alert({ severity: "critical" });
  assert.deepEqual(replay([ok([alert()]), ok([critical])]).sent, [
    ["opened fly:memory"],
    ["opened fly:memory"],
  ]);
  const hourly = replay(
    Array.from({ length: 7 }, () => ok([critical])),
    emptyState(),
    60 * MINUTE,
  );
  assert.deepEqual(hourly.sent.flat(), ["opened fly:memory", "reminder fly:memory"]);
});

test("a changing number does not change the saved state", () => {
  const first = replay([ok([alert()])]).state;
  const second = reconcile(first, [ok([alert({ detail: "86 %" })])], 10 * MINUTE).state;
  assert.deepEqual(second, first);
});

test("a failing check resolves nothing, and says after three runs that it is blind", () => {
  const { sent } = replay([ok([alert()]), failed, failed, failed, failed, ok([])]);
  assert.deepEqual(sent, [
    ["opened fly:memory"],
    [],
    [],
    ["opened watch:fly"],
    [],
    ["resolved fly:memory", "resolved watch:fly"],
  ]);
});

test("a check that did not run leaves its alerts and its blindness as they were", () => {
  const skipped: Outcome = { check: check("fly"), result: null };
  const { sent } = replay([ok([alert()]), failed, failed, failed, skipped]);
  assert.deepEqual(sent.at(-1), []);
});

test("occurrences are announced once, and those before the first run never", () => {
  const issue = { id: "sentry:new:1", severity: "warning", title: "", detail: "", link: "" } as const;
  const later = { ...issue, id: "sentry:new:2" };
  assert.deepEqual(replay([ok([], [issue]), ok([], [issue, later]), ok([], [later])], null).sent, [
    ["started"],
    ["occurrence sentry:new:2"],
    [],
  ]);
});

test("Slack text cannot ping the channel, and long lists are cut", () => {
  const opened: Message = { kind: "opened", alert: alert({ title: "<!channel> & co" }) };
  const payload = slackPayload(Array.from({ length: 20 }, () => opened));
  assert.equal(payload.attachments.length, 16);
  assert.match(payload.attachments[0]?.text ?? "", /&lt;!channel&gt; &amp; co/);
});
