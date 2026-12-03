# Changelog

Notable changes to Disblock. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Disblock has no
tagged release yet: everything below ships with the V1 described in
[docs/v1-blueprint.md](docs/v1-blueprint.md).

## [Unreleased]

### Added

- HTTP interactions runtime, part 1 (ROADMAP #28, PR #21):
  `POST /interactions/{bot_id}` verifies Discord's Ed25519 signature and
  timestamp with the bot application's public key, answers `PING`, builds
  autocomplete choices synchronously, and dispatches commands, components and
  modal submissions to the same interpreter, quota and activity log as the
  gateway.
- The application's interaction public key is stored when a bot is connected
  or its token replaced.
- Bots whose program has no gateway trigger and no scheduled task run without
  a gateway session.
- Bot settings show the bot's Interactions Endpoint URL with a copy button and
  the steps to paste it in the Discord Developer Portal (English and French).
- V1 blueprint ([docs/v1-blueprint.md](docs/v1-blueprint.md)): V1 definition,
  plans and amounts, workstreams A to I, release checklist, and the execution
  status with the remaining work for the HTTP interactions runtime.
- Discord platform v2 capability registry (`discord-capabilities.json`, PR #16).
- Editor browser data kept in LiliaDB WebAssembly (PR #17).
- External HTTPS request blocks with `{http.*}` JSON extraction, enriched block
  inspector, bot presence, token replacement, usage analytics, Discord command
  permissions, English and French interface, and a Playwright e2e suite.

### Changed

- App, landing and legal pages redesigned with the Disblock design system:
  icon-rail sidebar, preview and debug pane in the block editor, Night theme
  (PR #18, PR #22).
- ROADMAP brought up to date with the pricing and hosting strategy and the V1
  order.

### Fixed

- The Docker build copies the Discord capability registry (PR #20).
- The Blockly flyout keeps a fixed size and the canvas outlines are clean.
- The editor page heading is restored.

### Known issues

- HTTP interactions always answer with a deferred response: modals cannot open,
  ephemeral replies are posted publicly, and a refused quota leaves Discord's
  "thinking…" message unresolved. Bots connected before PR #21 need their
  token replaced to store the interaction public key. Both are fixed by part 2
  of workstream A.
