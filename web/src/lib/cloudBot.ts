import { createContext, useContext } from "react";

/**
 * The bot whose Cloud the images of a page come from, provided by the bot's pages. `null`
 * elsewhere: only addresses on the web are shown there.
 */
export const CloudBotContext = createContext<string | null>(null);

export function useCloudBot(): string | null {
  return useContext(CloudBotContext);
}
