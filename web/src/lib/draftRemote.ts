import { ApiError, api } from "../api.ts";
import type { DraftRemote } from "./drafts.ts";

/** Saves a bot's draft in its owner's account. */
export function draftRemote(botId: string): DraftRemote {
  return {
    load: () => api.draft(botId),
    save: (workspace, leaving) => api.saveDraft(botId, workspace, leaving),
    remove: () => api.deleteDraft(botId),
    isRetryable: (error) =>
      !(error instanceof ApiError) || error.status >= 500 || error.status === 429,
  };
}
