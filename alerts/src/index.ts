/**
 * Watches production from outside Fly, every five minutes, and tells Slack what changed.
 * It has no fetch handler: nothing on the internet can call it.
 */

import { readConfig } from "./config.ts";
import type { Settings } from "./config.ts";
import { runChecks } from "./run.ts";
import { postToSlack } from "./slack.ts";
import type { State } from "./state.ts";

interface Store {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
}

const STATE_KEY = "state";

export default {
  async scheduled(event: { scheduledTime: number }, env: Settings & { STATE: Store }) {
    const config = readConfig(env);
    const previous = (await env.STATE.get(STATE_KEY, "json")) as State | null;
    const { state, messages } = await runChecks(config, previous, event.scheduledTime);
    // Saved only once Slack has the messages: if it refuses them, the next run tries again.
    if (messages.length > 0) {
      await postToSlack(config.slackWebhookUrl, messages);
    }
    const next = JSON.stringify(state);
    if (next !== JSON.stringify(previous)) {
      await env.STATE.put(STATE_KEY, next);
    }
    // Last, so that a run that failed anywhere above misses its heartbeat.
    if (config.heartbeatUrl !== undefined) {
      const response = await fetch(config.heartbeatUrl, { signal: AbortSignal.timeout(10_000) });
      await response.body?.cancel();
    }
  },
};
