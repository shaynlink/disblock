import { type EmbedDraftSpec, isEmbedDraftSpec } from "../blocks/embedBuilder.ts";

/**
 * The message a visitor built with the public embed builder. Signing in does not keep a
 * return address, so it waits in the tab's session storage until the visitor opens a bot's
 * editor from the bots page, which adds it as a block.
 */
const KEY = "disblock.pendingEmbed";

export function rememberPendingEmbed(spec: EmbedDraftSpec): void {
  sessionStorage.setItem(KEY, JSON.stringify(spec));
}

export function pendingEmbed(): EmbedDraftSpec | null {
  const value = sessionStorage.getItem(KEY);
  if (!value) {
    return null;
  }
  try {
    const spec: unknown = JSON.parse(value);
    return isEmbedDraftSpec(spec) ? spec : null;
  } catch {
    return null;
  }
}

export function clearPendingEmbed(): void {
  sessionStorage.removeItem(KEY);
}
