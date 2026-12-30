/** Runs every check once against production and prints the Slack message instead of sending it. */

import { readFile } from "node:fs/promises";

import { readConfig } from "./config.ts";
import { runChecks } from "./run.ts";
import { slackPayload } from "./slack.ts";

const wrangler = JSON.parse(await readFile(new URL("../wrangler.json", import.meta.url), "utf8"));
const config = readConfig({
  ...process.env,
  ...wrangler.vars,
  SLACK_WEBHOOK_URL: "unused: nothing is sent",
});
const { state, messages } = await runChecks(config, null, Date.now());
console.log(JSON.stringify(slackPayload(messages), null, 2));
console.log(`${Object.keys(state.seen).length} past occurrences remembered without a message`);
