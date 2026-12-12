/**
 * Where to get help besides the docs, set at build time: the community Discord server and the
 * status page. Each is null until configured, and the pages leave its link out until then.
 */
function httpsUrl(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    return new URL(trimmed).protocol === "https:" ? trimmed : null;
  } catch {
    return null;
  }
}

export interface SupportLinks {
  discord: string | null;
  status: string | null;
}

/**
 * Keeps public support links safe to render in prerendered pages. The values are
 * build-time configuration, so an incomplete deployment simply omits a link.
 */
export function supportLinksFromEnv(env: {
  VITE_SUPPORT_DISCORD_URL?: string;
  VITE_STATUS_PAGE_URL?: string;
}): SupportLinks {
  return {
    discord: httpsUrl(env.VITE_SUPPORT_DISCORD_URL),
    status: httpsUrl(env.VITE_STATUS_PAGE_URL),
  };
}

const supportLinks = supportLinksFromEnv(import.meta.env);

/** The invite to the community Discord server. */
export const SUPPORT_DISCORD_URL = supportLinks.discord;

/** The public status page of Disblock's API and bot runtime. */
export const STATUS_PAGE_URL = supportLinks.status;
