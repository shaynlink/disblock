# PostHog Web Analytics Doctor

_Run: 2026-12-15T01:40:22Z_
_Window analyzed: unavailable — the active PostHog project could not be read_
_Project: unavailable_

## Summary

- **Warnings:** 0
- **Info:** 0
- **Fixes applied:** 1
- **Checks passed:** 0
- **Checks skipped:** 5

## Findings

The remote audit could not run. The configured project-scoped API key points to a project that PostHog reports as unavailable, and it cannot list organizations to select the correct one. No traffic or settings values were inferred from the screenshot.

## Fixes applied

- ✓ Pageleave integration — enabled PostHog History API pageview capture and removed the duplicate manual `$pageview` capture (`web/src/lib/analytics.ts`, `web/src/App.tsx`) (code)

## Manual follow-up

- Reconnect the PostHog CLI to the project shown in the screenshot, then configure its authorized URLs from observed production hosts. Do not remove an URL solely because it has no events: it can also indicate blocked tracking. https://posthog.com/docs/web-analytics/troubleshooting

## Checks passed

None — no remote checks could be performed.

## Checks skipped

- ✗ Partial reverse proxy — active project unavailable to the PostHog CLI.
- ✗ Dark authorized URLs — active project unavailable to the PostHog CLI.
- ✗ Pageleave coverage — active project unavailable to the PostHog CLI.
- ✗ Web Vitals coverage — active project unavailable to the PostHog CLI.
- ✗ Duplicate canonical URLs — active project unavailable to the PostHog CLI.

## Next steps

Deploy the application change and verify that `$pageleave` appears for the production host. Once the CLI is connected to the correct PostHog project, rerun the audit and set `app_urls` to the observed live origins.
