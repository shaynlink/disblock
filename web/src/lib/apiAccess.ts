import type { ApiScope, GivenAccess } from "../types.ts";

/** What a picker starts from: everything asked for but production, on every bot. */
export function suggestedAccess(scopes: readonly ApiScope[]): GivenAccess {
  return { scopes: scopes.filter((scope) => scope !== "deploy:production"), bot_ids: null };
}

/** Whether the access opens anything: the server refuses one without a permission or a bot. */
export function givesAccess(access: GivenAccess): boolean {
  return access.scopes.length > 0 && access.bot_ids?.length !== 0;
}
