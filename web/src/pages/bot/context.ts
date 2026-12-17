import { useOutletContext } from "react-router";
import type { BillingStatus } from "../../api.ts";
import type { Bot, BotDetail, BotIntents, DeployedEnvironment, Program } from "../../types.ts";

/** What a bot's pages share, provided by `BotLayout`. */
export interface BotOutlet {
  /** Latest summary, refreshed every few seconds for the live status. */
  bot: Bot;
  /** The editor's last saved draft, and the program production runs. */
  detail: BotDetail;
  /** The bot's plan and usage; `null` until loaded or when it could not be. */
  billing: BillingStatus | null;
  /** Privileged intents enabled on Discord; `null` until Discord answers, or when it does not. */
  intents: BotIntents | null;
  setEnabled: (enabled: boolean) => Promise<void>;
  onProgramSaved: (workspace: object, program: Program, environment: DeployedEnvironment) => void;
  onBotUpdated: (summary: Bot) => void;
}

export function useBot(): BotOutlet {
  return useOutletContext<BotOutlet>();
}
