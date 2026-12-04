import { type TemplateId, isTemplateId } from "../blocks/templateCatalog.ts";

/**
 * The template a visitor chose on a public template page. Signing in does not
 * keep a return address, so it waits in the tab's session storage until the
 * visitor picks a bot for it on the bots page.
 */
const KEY = "disblock.pendingTemplate";

export function rememberPendingTemplate(id: TemplateId): void {
  sessionStorage.setItem(KEY, id);
}

export function pendingTemplate(): TemplateId | null {
  const value = sessionStorage.getItem(KEY);
  return value && isTemplateId(value) ? value : null;
}

export function clearPendingTemplate(): void {
  sessionStorage.removeItem(KEY);
}
