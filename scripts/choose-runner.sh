#!/usr/bin/env bash
# Prints the label of the runner the CI jobs should use: `oasys-ci` when the Mac that runs Oasys
# takes a probe job in time, `ubuntu-24.04` otherwise. GitHub has no fallback of its own: a job
# waits up to a day for a self-hosted runner that is off.
#
# usage: GH_TOKEN=<token> GITHUB_REPOSITORY=<owner/name> choose-runner.sh [default branch]
set -euo pipefail

OASYS=oasys-ci
GITHUB=ubuntu-24.04
branch="${1:-main}"
timeout="${PROBE_TIMEOUT_SECONDS:-60}"
interval="${PROBE_INTERVAL_SECONDS:-3}"
actions="repos/$GITHUB_REPOSITORY/actions"
probe=""

api() {
  gh api -H "X-GitHub-Api-Version: 2026-03-10" "$@"
}

# A probe nobody took would stay queued for a day.
withdraw() {
  if [ -n "$probe" ]; then
    api -X POST "$actions/runs/$probe/cancel" >/dev/null 2>&1 || true
  fi
}
trap withdraw EXIT
trap 'exit 130' INT TERM

fall_back() {
  echo "::notice title=Runner::$1: the jobs run on GitHub" >&2
  echo "$GITHUB"
  exit 0
}

probe=$(api -X POST "$actions/workflows/runner-probe.yml/dispatches" \
  -f "ref=$branch" --jq .workflow_run_id) || {
  probe=""
  fall_back "the probe could not start"
}
[[ "$probe" =~ ^[0-9]+$ ]] || {
  probe=""
  fall_back "GitHub did not say which run is the probe"
}

deadline=$((SECONDS + timeout))
while [ "$SECONDS" -lt "$deadline" ]; do
  # An error here is worth another try until the deadline.
  state=$(api "$actions/runs/$probe" --jq '"\(.status) \(.conclusion)"') || state=unknown
  case "$state" in
    "completed success")
      probe=""
      echo "::notice title=Runner::Oasys takes jobs: the jobs run there" >&2
      echo "$OASYS"
      exit 0
      ;;
    completed*)
      probe=""
      fall_back "the probe failed on Oasys"
      ;;
  esac
  sleep "$interval"
done
fall_back "Oasys did not take the probe within $timeout seconds"
