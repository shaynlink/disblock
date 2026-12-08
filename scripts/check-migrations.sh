#!/usr/bin/env bash
# Migrations are append-only. A release runs `migrate` against a database
# that already applied every migration of the previous release, and sqlx
# refuses to start once an applied migration's checksum changed.
#
# Compare the working tree's migrations with those of BASE (a git ref,
# origin/main by default):
#   - every migration BASE has is here, byte for byte;
#   - every migration BASE lacks sorts after BASE's latest one;
#   - no two migrations share a version.
set -euo pipefail

base="${1:-origin/main}"
dir=migrations
cd "$(git rev-parse --show-toplevel)"

status=0
fail() {
  echo "error: $*" >&2
  status=1
}

version() {
  basename "$1" | cut -d_ -f1
}

base_files=$(git ls-tree --name-only "$base" -- "$dir/" | grep '\.sql$' || true)
latest=""
for file in $base_files; do
  file_version=$(version "$file")
  if [[ "$file_version" > "$latest" ]]; then
    latest=$file_version
  fi
  if [[ ! -f "$file" ]]; then
    fail "$file is on $base but not here: merge $base, and never delete an applied migration"
  elif ! git diff --quiet "$base" -- "$file"; then
    fail "$file differs from $base: write a new migration instead of editing an applied one"
  fi
done

for file in "$dir"/*.sql; do
  if grep -qxF "$file" <<<"$base_files"; then
    continue
  fi
  file_version=$(version "$file")
  if [[ ! "$file_version" > "$latest" ]]; then
    fail "$file must sort after $base's latest migration ($latest): give it a later version"
  fi
done

duplicates=$(for file in "$dir"/*.sql; do version "$file"; done | sort | uniq -d)
if [[ -n "$duplicates" ]]; then
  fail "several migrations share a version: $(echo "$duplicates" | tr '\n' ' ')"
fi

if [[ $status -eq 0 ]]; then
  echo "migrations: append-only against $base"
fi
exit $status
