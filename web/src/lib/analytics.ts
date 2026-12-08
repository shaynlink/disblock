import { LOGIN_URL } from "../api.ts";

const ATTRIBUTION_STORAGE_KEY = "disblock.attribution";
const ATTRIBUTION_QUERY_KEYS = [
  "ref",
  "campaign",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
] as const;

export interface AttributionParams {
  ref?: string;
  campaign?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  landing_path?: string;
  referrer?: string;
}

type PosthogClient = {
  init: (key: string, options: Record<string, unknown>) => void;
  capture: (event: string, properties?: Record<string, unknown>) => void;
  identify: (distinctId: string, properties?: Record<string, unknown>) => void;
  reset: () => void;
};

let clientPromise: Promise<PosthogClient | null> | null = null;
let lastIdentifiedId: string | null = null;
let lastPageviewPath: string | null = null;

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function getPosthogClient(): Promise<PosthogClient | null> {
  if (!isBrowser()) {
    return Promise.resolve(null);
  }
  const key = import.meta.env.VITE_POSTHOG_KEY?.trim();
  if (!key) {
    return Promise.resolve(null);
  }
  if (!clientPromise) {
    const apiHost = import.meta.env.VITE_POSTHOG_HOST?.trim() || "https://eu.i.posthog.com";
    clientPromise = import("posthog-js")
      .then((mod) => {
        const instance = mod.default as unknown as PosthogClient;
        instance.init(key, {
          api_host: apiHost,
          person_profiles: "identified_only",
          capture_pageview: false,
          capture_pageleave: true,
          persistence: "memory",
          autocapture: false,
        });
        return instance;
      })
      .catch(() => null);
  }
  return clientPromise;
}

export function readStoredAttribution(): AttributionParams {
  if (!isBrowser()) {
    return {};
  }
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as AttributionParams) : {};
  } catch {
    return {};
  }
}

export function captureAttributionFromLocation(): AttributionParams {
  if (!isBrowser()) {
    return {};
  }
  const existing = readStoredAttribution();
  const next: AttributionParams = { ...existing };
  const params = new URLSearchParams(window.location.search);
  let changed = false;

  for (const key of ATTRIBUTION_QUERY_KEYS) {
    const value = params.get(key)?.trim();
    if (value && value.length <= 128) {
      next[key] = value.slice(0, 128);
      changed = true;
    }
  }
  if (!next.landing_path) {
    next.landing_path = `${window.location.pathname}${window.location.search}`.slice(0, 255);
    changed = true;
  }
  if (!next.referrer && document.referrer) {
    try {
      const refUrl = new URL(document.referrer);
      if (refUrl.origin !== window.location.origin) {
        next.referrer = document.referrer.slice(0, 255);
        changed = true;
      }
    } catch {
      // Ignore invalid referrer URLs.
    }
  }

  if (changed) {
    try {
      window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage access errors.
    }
  }
  return next;
}

/**
 * Builds the Discord OAuth login URL, forwarding captured referral / UTM parameters
 * so `/api/auth/login` can persist first-touch attribution in an HttpOnly cookie.
 * During Node SSR (`typeof window === "undefined"`), returns bare `LOGIN_URL`.
 */
export function loginUrl(): string {
  if (!isBrowser()) {
    return LOGIN_URL;
  }
  const attr = captureAttributionFromLocation();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(attr)) {
    if (typeof value === "string" && value.trim()) {
      params.set(key, value.trim());
    }
  }
  const qs = params.toString();
  return qs ? `${LOGIN_URL}?${qs}` : LOGIN_URL;
}

export function trackEvent(event: string, properties?: Record<string, unknown>): void {
  if (!isBrowser()) {
    return;
  }
  void getPosthogClient().then((client) => {
    client?.capture(event, { ...readStoredAttribution(), ...properties });
  });
}

export function trackPageView(pathname: string): void {
  if (!isBrowser() || lastPageviewPath === pathname) {
    return;
  }
  lastPageviewPath = pathname;
  trackEvent("$pageview", {
    $current_url: window.location.href,
    path: pathname,
  });
}

export function identifyUser(user: {
  id: string;
  username: string;
  admitted_at?: string | null;
}): void {
  if (!isBrowser() || lastIdentifiedId === user.id) {
    return;
  }
  lastIdentifiedId = user.id;
  void getPosthogClient().then((client) => {
    client?.identify(user.id, {
      username: user.username,
      waitlisted: user.admitted_at == null,
    });
  });
}

export function resetAnalytics(): void {
  if (!isBrowser()) {
    return;
  }
  lastIdentifiedId = null;
  lastPageviewPath = null;
  void getPosthogClient().then((client) => {
    client?.reset();
  });
}
