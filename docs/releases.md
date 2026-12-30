# Disblock releases

A product version covers the API and web app together. The newest entry of
[`releases.json`](../releases.json) gives the stable version and the public copy
in English and French. The Git commit still identifies the image, the Sentry
build and the exact code to deploy. Bot program versions are independent.

## Prepare a version

Keep one candidate at a time. If the first entry has no published GitHub
Release yet, update it in place and run `pnpm release:sync`. The initial
candidate is `0.1.0`.

After that version ships, prepare a JSON file containing the next entry's
`en` and `fr` objects. Each has a short `title`, a `summary` of 31–160 characters
and a nonempty `changes` list. Write one line per change in each language.
From the repository root, run the following commands with Node 26 and pnpm.

```sh
pnpm release:prepare minor /path/to/notes.json
pnpm release:check
DISBLOCK_PREVIEW_RELEASES=1 pnpm --dir web dev
```

Choose `patch` for fixes, `minor` for compatible features or `major` for breaking
changes. The prepare command increments the version and regenerates the
managed section of [CHANGELOG.md](../CHANGELOG.md). Commit both files.
CI validates the copy, the version order and the generated changelog, then
previews the articles in the web tests. Preview URLs include
`/blog/tag/changelog/` and `/fr/blog/tag/changelog/`.

## Promote from main

1. Wait for the main CI image and verify staging. Staging never publishes
   release announcements. The deploy job requires the existing
   [production configuration](operations.md), including the HTTPS `SITE_URL`.
2. Run **Deploy** from `main` with target `production` and the full commit SHA
   in `version`. Follow the existing production approval process.
3. The workflow compares the history with published GitHub Releases and their
   Git tags. It rejects a reused version on a different commit, any gap and
   changes to shipped notes before touching Fly or Cloudflare.
4. Production first serves the API and a web build with the previous notes.
   The workflow checks the API response and revision through the public host,
   then checks the revision and canonical URL on both blog indexes.
5. On success a second web build adds the article, archive, RSS entries,
   sitemap URLs and bell. Opening the article clears the unread badge for
   that version in the current browser. The app and site share this state.
6. The workflow checks each localized article's build, version, canonical URL
   and HTML language. It also checks the English and French index links and RSS entries.
   A separate job with `contents: write` rechecks the live deployment and
   creates `vX.Y.Z` at the deployed SHA with bilingual GitHub Release notes.
   Allow this job to create release tags in repository rules.

## Follow the changelog

Subscribe to [English release notes](https://disblock.org/blog/changelog/rss.xml)
or [French release notes](https://disblock.org/fr/blog/changelog/rss.xml).
Both RSS 2.0 feeds include the full change list, newest version first, and
keep a stable permalink per version. The same addresses serve an empty
channel before the first release. The general blog feeds still include guides.

The production check requires the deployed version at the top of each feed.
After the GitHub Release is published, the workflow sends only the two public
feed URLs to [Google’s WebSub hub](https://pubsubhubbub.appspot.com/).
Compatible subscribers can receive updates immediately. Other readers choose
their own polling schedule. The feeds suggest one minute and support ETags.
A visible site or app tab checks the feed's `X-Disblock-Version` header every
15 seconds and when it becomes visible. A new release updates the bell without
reloading the editor. Opening that link loads the new version of the site.

If the hub fails three times, the publish job fails visibly. Retry that job for
the same deployment to resend the notification. The release already exists
and the RSS feeds remain available. No hub request runs on preview or staging.

### Discord announcements

The Disblock bot follows the English changelog in the Disblock server and
posts to [#changelog](https://discord.com/channels/1427467027928453181/1580238313670058028).
Keep one **RSS item** trigger with WebSub enabled. The first read records
existing entries. Subsequent reads deduplicate by item ID, including when a
WebSub notification and the 60-second poll overlap. A poll can see the public
article before the GitHub tag is created.

The first embed uses the English title, summary and change list. The second
links to the same article in every language. Each label includes the flag of
the locale’s formatting region. Latin American Spanish uses 🌎 because it
covers several countries. When adding a locale or changing
a route prefix, run `node scripts/release.mjs discord-links` and paste the
result into the second embed in the bot editor. The release check validates
the English text and all links against Discord's embed limits.
Use lowercase variable names in
both the imported blocks and their placeholders. Simulate with a real English
RSS item and check both embeds before saving. Keep the existing verification
handlers and grant the bot Send Messages and Embed Links in this channel.

## Retry or roll back

A failed initial check leaves the new article hidden. If publication fails
after the second Worker deploy, the article may already be visible and its
GitHub link may be pending. Retry the failed job for that same SHA. It checks
what is live again before tagging. Re-running a published SHA rebuilds its
blog without creating a duplicate release. If a standalone tag or draft
already reserves the version, reconcile it on GitHub before retrying.

For a [rollback](operations.md#roll-back), supply the original commit of a
published version. The site returns to the history available in that commit.
GitHub retains later releases. Older images from before versioning still use
the legacy deploy path without a new announcement.
