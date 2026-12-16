#!/usr/bin/env bash
# Web container: install the Linux packages, then run Vite with hot reload.
set -euo pipefail
cd /workspace/web

export npm_config_store_dir=/cache/pnpm-store CI=true
npm install --global --no-fund --no-audit \
  "pnpm@$(node -p 'require("./package.json").devEngines.packageManager.version')"
pnpm install --frozen-lockfile
exec pnpm exec vp dev --host 0.0.0.0 --port 5173 --strictPort
