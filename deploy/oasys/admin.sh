#!/usr/bin/env bash
set -euo pipefail

cd /workspace/admin
export npm_config_cache=/cache/npm

pnpm install --frozen-lockfile
exec pnpm exec vp dev --host "${ADMIN_UI_HOST:-0.0.0.0}" --port "${ADMIN_UI_PORT:-5174}" --strictPort
