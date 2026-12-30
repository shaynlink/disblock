/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_RELEASE_VERSION?: string;
  readonly VITE_SENTRY_ENVIRONMENT?: string;
  readonly VITE_INTERACTIONS_ORIGIN?: string;
  readonly VITE_SUPPORT_DISCORD_URL?: string;
  readonly VITE_STATUS_PAGE_URL?: string;
  readonly VITE_LEGAL_EMAIL?: string;
  readonly VITE_POSTHOG_KEY?: string;
  readonly VITE_POSTHOG_HOST?: string;
  readonly VITE_WEBMCP_TRIAL_TOKEN?: string;
}

declare const __RELEASES__: import("./data/releasePosts.ts").ReleaseMeta[];
declare const __RELEASES_EN__: import("./data/releasePosts.ts").ReleaseNotes[];
declare const __RELEASES_FR__: import("./data/releasePosts.ts").ReleaseNotes[];
