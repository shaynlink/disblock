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

/** The invite to the community Discord server. */
export const SUPPORT_DISCORD_URL: string | null = httpsUrl(
  import.meta.env.VITE_SUPPORT_DISCORD_URL,
);

/** The public status page of Disblock's API and bot runtime. */
export const STATUS_PAGE_URL: string | null = httpsUrl(import.meta.env.VITE_STATUS_PAGE_URL);
