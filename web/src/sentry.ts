import * as Sentry from "@sentry/react";
import { useEffect } from "react";
import {
  createRoutesFromChildren,
  matchRoutes,
  useLocation,
  useNavigationType,
} from "react-router";

const dsn = import.meta.env.VITE_SENTRY_DSN;
/** `production` and `staging` come from the deploy; local builds report `development`. */
const environment =
  import.meta.env.VITE_SENTRY_ENVIRONMENT ?? (import.meta.env.DEV ? "development" : "production");
/** Production samples; development and staging keep everything to debug releases. */
const sampleRate = environment === "production" ? 0.1 : 1.0;

/**
 * Error tracking, tracing, logs and Session Replay. Disabled when no DSN is
 * configured, so local development sends nothing by default.
 *
 * Replay is about 40 KB gzip, as much as the rest of the error tracking: it loads once the
 * browser is idle instead of with the app, so it never delays hydration. Errors raised
 * before then are reported without a replay.
 */
if (dsn) {
  Sentry.init({
    dsn,
    environment,
    release: import.meta.env.VITE_RELEASE_VERSION,
    integrations: [
      Sentry.reactRouterV7BrowserTracingIntegration({
        useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes,
      }),
      // Forward warnings and errors written to the console as Sentry logs.
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
    tracesSampleRate: sampleRate,
    // Only our own API, which is same-origin behind the Cloudflare Worker.
    tracePropagationTargets: [/^\/api\//],
    replaysSessionSampleRate: sampleRate,
    replaysOnErrorSampleRate: 1.0,
    // Blockly fetches its click and drop sounds without handling a refusal (offline, or a
    // network that blocks its host): the editor then only stays silent.
    ignoreErrors: [/\(static\.blockly\.com\)$/],
  });

  const loadReplay = () => {
    import("./sentryReplay.ts").then(
      ({ replayIntegration }) => {
        // Text and media stay masked: bot tokens and member data never leave the page.
        Sentry.addIntegration(replayIntegration({ maskAllText: true, blockAllMedia: true }));
      },
      // The visitor went offline or left, or a deploy replaced the file: errors are then
      // reported without a replay, which is not an error of its own.
      () => undefined,
    );
  };
  // Safari has no requestIdleCallback.
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(loadReplay, { timeout: 5000 });
  } else {
    setTimeout(loadReplay, 2000);
  }
}
