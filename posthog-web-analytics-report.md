# PostHog Web Analytics Doctor

_Run: 2026-12-15T01:42:57Z_
_Window analyzed: PostHog Installation Health_
_Project: Default project_

## Summary

- **Warnings:** 1
- **Info:** 0
- **Fixes applied:** 2
- **Checks passed:** 3
- **Checks skipped:** 1

## Findings

### Pageleave events are not observed

- **Severity:** warning
- **Check:** Pageleave coverage
- **Affected:** production web analytics integration
- **Evidence:** PostHog Installation Health shows `$pageview` flowing and `$pageleave` as the sole remaining recommendation.
- **Outcome:** Fixed in source — enabled History API pageview capture so the configured `capture_pageleave: true` can emit unload events. This requires deployment before PostHog can observe the event. https://posthog.com/docs/libraries/js#config

## Fixes applied

- ✓ Pageleave integration — enabled PostHog History API pageview capture and removed the duplicate manual `$pageview` capture (`web/src/lib/analytics.ts`, `web/src/App.tsx`) (code)
- ✓ Authorized URLs — authorized `https://disblock.org` in PostHog's Web Analytics settings (settings)

## Manual follow-up

None.

## Checks passed

- ✓ Pageview capture — PostHog reports `$pageview` events are flowing.
- ✓ Authorized URLs — PostHog confirms analytics are filtered to the authorized production domain.
- ✓ Reverse proxy — PostHog confirms it is configured.
- ✓ Scroll depth — PostHog reports tracking is enabled.
- ✓ Session IDs — PostHog reports pageviews include a session ID.
- ✓ Performance monitoring — PostHog reports the check passes.

## Checks skipped

- ✗ Duplicate canonical URLs — requires the full host/path audit, which the configured project-scoped CLI key cannot run against the active browser project.

## Next steps

Deploy the application change, visit `https://disblock.org`, then leave the page and refresh Installation Health. The recommendation should clear once PostHog receives `$pageleave` events.
