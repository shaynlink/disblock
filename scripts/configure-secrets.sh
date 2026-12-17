#!/usr/bin/env bash
# Configure one Disblock environment without exposing secrets in shell history.
# Existing values are kept unless --overwrite is passed. The script can target
# only the provider sections needed for a partial setup, for example Stripe.
#
# Requirements: gh, flyctl and wrangler logged in for staging and production;
# the Sentry CLI (`sentry auth login`) to fetch DSNs instead of typing them.
#
# Usage:
#   scripts/configure-secrets.sh development [--overwrite]
#   scripts/configure-secrets.sh staging|production [options]
#
# Options:
#   --only SECTION[,SECTION]  Configure only these sections.
#   --skip SECTION[,SECTION]  Do not configure these sections.
#   --tag TAG                 Suffix a newly created Fly deploy token with TAG.
#   --overwrite               Prompt for existing mutable values too.
#   --help                    Show this help.
#
# Sections: github, fly, cloudflare, storage, stripe, sentry, site
#
# Examples:
#   scripts/configure-secrets.sh production --only stripe
#   scripts/configure-secrets.sh production --skip cloudflare,sentry
#   scripts/configure-secrets.sh production --only github --tag ci-rotation
#   scripts/configure-secrets.sh production --only site --overwrite
set -euo pipefail

REPO="shaynlink/disblock"
SENTRY_ORG="${SENTRY_ORG:-nvbes}"
overwrite=false
only_sections=""
skip_sections=""
tag=""

usage() {
  printf '%s\n' \
    'Usage:' \
    '  scripts/configure-secrets.sh development [--overwrite]' \
    '  scripts/configure-secrets.sh staging|production [options]' \
    '' \
    'Options:' \
    '  --only SECTION[,SECTION]  Configure only these sections.' \
    '  --skip SECTION[,SECTION]  Do not configure these sections.' \
    '  --tag TAG                 Suffix a newly created Fly deploy token with TAG.' \
    '  --overwrite               Prompt for existing mutable values too.' \
    '  --help                    Show this help.' \
    '' \
    'Sections: github, fly, cloudflare, storage, stripe, sentry, site'
}

die() {
  echo "error: $*" >&2
  exit 1
}

append_sections() {
  local current="$1" incoming="$2"
  if [ -n "$current" ]; then
    printf '%s,%s' "$current" "$incoming"
  else
    printf '%s' "$incoming"
  fi
}

validate_sections() {
  local section
  local sections="$1"
  [ -z "$sections" ] && return
  local IFS=','
  read -r -a parsed <<<"$sections"
  for section in "${parsed[@]}"; do
    case "$section" in
      github|fly|cloudflare|storage|stripe|sentry|site) ;;
      *) die "unknown section '$section' (choose github, fly, cloudflare, storage, stripe, sentry or site)" ;;
    esac
  done
}

has_section() {
  local sections="$1" wanted="$2" section
  [ -z "$sections" ] && return 1
  local IFS=','
  read -r -a parsed <<<"$sections"
  for section in "${parsed[@]}"; do
    [ "$section" = "$wanted" ] && return 0
  done
  return 1
}

selected() {
  local section="$1"
  if [ -n "$only_sections" ] && ! has_section "$only_sections" "$section"; then
    return 1
  fi
  ! has_section "$skip_sections" "$section"
}

[ "${1:-}" = "--help" ] || [ "${1:-}" = "-h" ] && {
  usage
  exit 0
}
target="${1:-}"
[ -n "$target" ] || { usage >&2; exit 1; }
shift || true
while [ "$#" -gt 0 ]; do
  case "$1" in
    --only)
      [ "$#" -gt 1 ] || die "--only needs a comma-separated section list"
      only_sections="$(append_sections "$only_sections" "$2")"
      shift 2
      ;;
    --skip)
      [ "$#" -gt 1 ] || die "--skip needs a comma-separated section list"
      skip_sections="$(append_sections "$skip_sections" "$2")"
      shift 2
      ;;
    --tag)
      [ "$#" -gt 1 ] || die "--tag needs a value"
      tag="$2"
      shift 2
      ;;
    --overwrite)
      overwrite=true
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *) die "unknown option '$1' (run $0 --help)" ;;
  esac
done
validate_sections "$only_sections"
validate_sections "$skip_sections"
[ -z "$tag" ] || [[ "$tag" =~ ^[a-z0-9][a-z0-9-]{0,48}$ ]] \
  || die "--tag must use lowercase letters, digits and hyphens"

case "$target" in
  development) ;;
  staging) app="disblock-api-staging"; worker_config="wrangler.staging.jsonc" ;;
  production) app="disblock-api"; worker_config="wrangler.jsonc" ;;
  *) die "environment must be development, staging or production" ;;
esac
root="$(cd "$(dirname "$0")/.." && pwd)"

# Read a value without echoing it. Empty answers deliberately keep or skip it.
ask_secret() {
  local value
  read -rsp "$1: " value </dev/tty
  echo >&2
  printf '%s' "$value"
}

ask_visible() {
  local value
  read -rp "$1: " value </dev/tty
  printf '%s' "$value"
}

set_dotenv() {
  local file="$1" key="$2" value="$3" temporary
  touch "$file"
  chmod 600 "$file"
  temporary="$(mktemp "${file}.XXXXXX")"
  grep -v "^${key}=" "$file" >"$temporary" || true
  printf '%s=%s\n' "$key" "$value" >>"$temporary"
  mv "$temporary" "$file"
}

# DSNs are public keys (they ship in the web bundle), so they may be shown.
sentry_dsn() {
  local dsn=""
  if command -v sentry >/dev/null && sentry auth status >/dev/null 2>&1; then
    dsn="$(sentry dsn list "$SENTRY_ORG/$1" --json 2>/dev/null \
      | grep -oE 'https://[^"]+@[^"]+ingest[^"]+' | head -n 1 || true)"
  fi
  if [ -z "$dsn" ]; then
    read -rp "DSN of the Sentry project $SENTRY_ORG/$1 (Enter to skip): " dsn </dev/tty
  fi
  printf '%s' "$dsn"
}

if [ "$target" = development ]; then
  [ -z "$only_sections$skip_sections$tag" ] || die "section filters and --tag apply only to staging or production"
  echo "== development: local Sentry DSNs (.env and web/.env.local, both git-ignored)"
  server_dsn="$(sentry_dsn disblock-server)"
  web_dsn="$(sentry_dsn disblock-web)"
  [ -f "$root/.env" ] || cp "$root/.env.example" "$root/.env"
  if [ "$overwrite" = true ] || ! grep -q '^SENTRY_DSN=' "$root/.env"; then
    set_dotenv "$root/.env" SENTRY_DSN "$server_dsn"
  fi
  if [ "$overwrite" = true ] || ! grep -q '^SENTRY_ENVIRONMENT=' "$root/.env"; then
    set_dotenv "$root/.env" SENTRY_ENVIRONMENT development
  fi
  if [ "$overwrite" = true ] || ! grep -q '^SENTRY_TRACES_SAMPLE_RATE=' "$root/.env"; then
    set_dotenv "$root/.env" SENTRY_TRACES_SAMPLE_RATE 1.0
  fi
  if [ "$overwrite" = true ] || ! grep -q '^VITE_SENTRY_DSN=' "$root/web/.env.local" 2>/dev/null; then
    set_dotenv "$root/web/.env.local" VITE_SENTRY_DSN "$web_dsn"
  fi
  echo "Done: restart the API and the Vite dev server to pick them up."
  exit 0
fi

# Listing metadata before deciding whether to prompt avoids replacing a secret
# merely because a provider command failed. Values are never read or printed.
fly_secret_names=""
github_secret_names=""
github_variable_names=""
repo_variable_names=""

load_fly_secret_names() {
  [ -n "$fly_secret_names" ] && return
  fly_secret_names="$(flyctl secrets list --app "$app" --json)" || exit 1
}

has_fly_secret() {
  load_fly_secret_names
  grep -qiE "\"name\"[[:space:]]*:[[:space:]]*\"$1\"" <<<"$fly_secret_names"
}

load_github_secret_names() {
  [ -n "$github_secret_names" ] && return
  github_secret_names="$(gh secret list --env "$target" --repo "$REPO" --json name --jq '.[].name')" || exit 1
}

has_github_secret() {
  load_github_secret_names
  grep -qx "$1" <<<"$github_secret_names"
}

load_github_variable_names() {
  [ -n "$github_variable_names" ] && return
  github_variable_names="$(gh variable list --env "$target" --repo "$REPO" --json name --jq '.[].name')" || exit 1
}

has_github_variable() {
  load_github_variable_names
  grep -qx "$1" <<<"$github_variable_names"
}

load_repo_variable_names() {
  [ -n "$repo_variable_names" ] && return
  repo_variable_names="$(gh variable list --repo "$REPO" --json name --jq '.[].name')" || exit 1
}

has_repo_variable() {
  load_repo_variable_names
  grep -qx "$1" <<<"$repo_variable_names"
}

env_file="$(mktemp)"
trap 'rm -f "$env_file"' EXIT
chmod 600 "$env_file"
staged_fly_secrets=0

stage_fly_secret() {
  printf '%s=%s\n' "$1" "$2" >>"$env_file"
  staged_fly_secrets=$((staged_fly_secrets + 1))
}

# Ask only for a missing Fly secret unless the caller deliberately requested
# overwrite. An empty answer neither clears nor stages a value.
set_fly_secret() {
  local name="$1" prompt="$2" value=""
  if [ "$overwrite" = false ] && has_fly_secret "$name"; then
    echo "$name already set: kept."
    return
  fi
  value="$(ask_secret "$prompt (Enter to keep or skip)")"
  if [ -n "$value" ]; then
    stage_fly_secret "$name" "$value"
  else
    echo "$name not changed."
  fi
}

set_fly_visible_secret() {
  local name="$1" prompt="$2" value=""
  if [ "$overwrite" = false ] && has_fly_secret "$name"; then
    echo "$name already set: kept."
    return
  fi
  value="$(ask_visible "$prompt (Enter to keep or skip)")"
  if [ -n "$value" ]; then
    stage_fly_secret "$name" "$value"
  else
    echo "$name not changed."
  fi
}

set_github_secret() {
  local name="$1" prompt="$2" value=""
  if [ "$overwrite" = false ] && has_github_secret "$name"; then
    echo "$name already set: kept."
    return
  fi
  value="$(ask_secret "$prompt (Enter to keep or skip)")"
  if [ -n "$value" ]; then
    printf '%s' "$value" | gh secret set "$name" --env "$target" --repo "$REPO"
  else
    echo "$name not changed."
  fi
}

set_github_variable() {
  local name="$1" prompt="$2" value=""
  if [ "$overwrite" = false ] && has_github_variable "$name"; then
    echo "$name already set: kept."
    return
  fi
  value="$(ask_visible "$prompt (Enter to keep or skip)")"
  if [ -n "$value" ]; then
    gh variable set "$name" --env "$target" --repo "$REPO" --body "$value"
  else
    echo "$name not changed."
  fi
}

if selected github; then
  echo "== $target: GitHub Actions secrets"
  if [ "$overwrite" = false ] && has_github_secret FLY_API_TOKEN; then
    echo "FLY_API_TOKEN already set: kept."
  else
    token_name="github-actions-$target"
    [ -z "$tag" ] || token_name="$token_name-$tag"
    echo "Creating a Fly deploy token named $token_name..."
    flyctl tokens create deploy --app "$app" --name "$token_name" \
      | gh secret set FLY_API_TOKEN --env "$target" --repo "$REPO"
  fi
  set_github_secret CLOUDFLARE_API_TOKEN "CLOUDFLARE_API_TOKEN ('Edit Cloudflare Workers' permission)"
  set_github_secret OPS_ALERT_WEBHOOK_URL "OPS_ALERT_WEBHOOK_URL (Discord or Slack webhook, optional)"
fi

if selected fly; then
  echo "== $target: Fly.io core app secrets ($app)"
  set_fly_secret DATABASE_URL "DATABASE_URL (Neon, disblock_app role: rows only, sslmode=require)"
  set_fly_secret MIGRATION_DATABASE_URL "MIGRATION_DATABASE_URL (Neon owner role: used only by migrate)"
  set_fly_visible_secret PUBLIC_URL "PUBLIC_URL (the Worker's https URL; add PUBLIC_URL/api/auth/callback to Discord OAuth2)"
  set_fly_visible_secret DISCORD_CLIENT_ID "DISCORD_CLIENT_ID"
  set_fly_secret DISCORD_CLIENT_SECRET "DISCORD_CLIENT_SECRET"

  # Regenerating this key would make all stored bot tokens unreadable, even
  # with --overwrite. Rotation requires a migration plan, not an installer flag.
  if has_fly_secret ENCRYPTION_KEY; then
    echo "ENCRYPTION_KEY already set: always kept."
  else
    stage_fly_secret ENCRYPTION_KEY "$(openssl rand -base64 32)"
    echo "ENCRYPTION_KEY generated. Fly never shows it again: store it safely."
  fi
fi

if selected cloudflare; then
  echo "== $target: Cloudflare Worker secret"
  # The Worker and Fly must share ORIGIN_SECRET. Do not rotate an existing
  # value automatically: the currently deployed Worker may still use it.
  if has_fly_secret ORIGIN_SECRET; then
    echo "ORIGIN_SECRET already set: always kept."
  else
    origin_secret="$(openssl rand -hex 32)"
    if printf '%s' "$origin_secret" \
      | (cd "$root/web" && pnpm exec wrangler secret put ORIGIN_SECRET --config "$worker_config"); then
      stage_fly_secret ORIGIN_SECRET "$origin_secret"
      echo "ORIGIN_SECRET set on the Worker and staged on Fly."
    else
      echo "Worker not reachable yet: ORIGIN_SECRET was not staged." >&2
      echo "Rerun with --only cloudflare after the first Worker deploy." >&2
    fi
  fi
fi

if selected storage; then
  echo "== $target: Cloudflare R2 bucket of the Cloud images ($app)"
  storage_names=(R2_ENDPOINT R2_BUCKET R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY)
  storage_values=()
  storage_missing=()
  for name in "${storage_names[@]}"; do
    if [ "$overwrite" = false ] && has_fly_secret "$name"; then
      echo "$name already set: kept."
      continue
    fi
    case "$name" in
      R2_ENDPOINT) value="$(ask_visible "$name (https://<account>.r2.cloudflarestorage.com, Enter to keep or skip)")" ;;
      R2_BUCKET) value="$(ask_visible "$name (Enter to keep or skip)")" ;;
      *) value="$(ask_secret "$name (Enter to keep or skip)")" ;;
    esac
    if [ -n "$value" ]; then
      storage_values+=("$name=$value")
    elif ! has_fly_secret "$name"; then
      storage_missing+=("$name")
    fi
  done
  if [ "${#storage_missing[@]}" -gt 0 ]; then
    echo "Storage not changed: configuration would be incomplete (missing: ${storage_missing[*]})." >&2
  elif [ "${#storage_values[@]}" -gt 0 ]; then
    for entry in "${storage_values[@]}"; do
      stage_fly_secret "${entry%%=*}" "${entry#*=}"
    done
  fi
  # The web build allows browsers to upload to this address.
  set_github_variable R2_ENDPOINT "R2_ENDPOINT (the same address, for the web build)"
fi

if selected stripe; then
  echo "== $target: Stripe billing secrets ($app)"
  stripe_names=(
    STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET
    STRIPE_PRICE_NANO_MONTH STRIPE_PRICE_NANO_YEAR
    STRIPE_PRICE_STARTER_MONTH STRIPE_PRICE_STARTER_YEAR
    STRIPE_PRICE_PRO_MONTH STRIPE_PRICE_PRO_YEAR
    STRIPE_PRICE_ULTRA_MONTH STRIPE_PRICE_ULTRA_YEAR
    STRIPE_PRICE_MAX_MONTH STRIPE_PRICE_MAX_YEAR
    STRIPE_PRICE_CREDITS_5 STRIPE_PRICE_CREDITS_10 STRIPE_PRICE_CREDITS_20
  )
  stripe_values=()
  stripe_missing=()
  for name in "${stripe_names[@]}"; do
    if [ "$overwrite" = false ] && has_fly_secret "$name"; then
      echo "$name already set: kept."
      continue
    fi
    case "$name" in
      STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET)
        value="$(ask_secret "$name (Enter to keep or skip)")"
        ;;
      *)
        value="$(ask_visible "$name (price_..., Enter to keep or skip)")"
        ;;
    esac
    if [ -n "$value" ]; then
      stripe_values+=("$name=$value")
    elif ! has_fly_secret "$name"; then
      stripe_missing+=("$name")
    fi
  done
  if [ "${#stripe_missing[@]}" -gt 0 ]; then
    echo "Stripe not changed: configuration would be incomplete (missing: ${stripe_missing[*]})." >&2
  else
    for entry in "${stripe_values[@]}"; do
      stage_fly_secret "${entry%%=*}" "${entry#*=}"
    done
  fi
fi

if selected sentry; then
  echo "== $target: Sentry"
  if [ "$overwrite" = false ] && has_fly_secret SENTRY_DSN; then
    echo "SENTRY_DSN already set: kept."
  else
    server_dsn="$(sentry_dsn disblock-server)"
    [ -z "$server_dsn" ] || stage_fly_secret SENTRY_DSN "$server_dsn"
  fi
  if [ "$overwrite" = false ] && has_github_variable SENTRY_WEB_DSN; then
    echo "SENTRY_WEB_DSN already set: kept."
  else
    web_dsn="$(sentry_dsn disblock-web)"
    [ -z "$web_dsn" ] || gh variable set SENTRY_WEB_DSN --env "$target" --repo "$REPO" --body "$web_dsn"
  fi
  if [ "$overwrite" = true ] || ! has_repo_variable SENTRY_ORG; then
    gh variable set SENTRY_ORG --repo "$REPO" --body "$SENTRY_ORG"
  else
    echo "SENTRY_ORG already set: kept."
  fi
  set_github_secret SENTRY_AUTH_TOKEN "SENTRY_AUTH_TOKEN (organization token with release access; without it, Sentry shows minified code)"
fi

if selected site; then
  echo "== $target: public-site GitHub variables"
  set_github_variable SITE_URL "SITE_URL (the site's https origin, canonical links and sitemap)"
  set_github_variable SUPPORT_DISCORD_URL "SUPPORT_DISCORD_URL (https invite, optional)"
  set_github_variable STATUS_PAGE_URL "STATUS_PAGE_URL (https status page, optional)"
  set_github_variable LEGAL_PUBLISHER "LEGAL_PUBLISHER"
  set_github_variable LEGAL_FORM "LEGAL_FORM"
  set_github_variable LEGAL_ADDRESS "LEGAL_ADDRESS"
  set_github_variable LEGAL_REGISTRATION "LEGAL_REGISTRATION (RCS or SIRET)"
  set_github_variable LEGAL_VAT "LEGAL_VAT (number or exemption)"
  set_github_variable LEGAL_PUBLICATION_DIRECTOR "LEGAL_PUBLICATION_DIRECTOR"
  set_github_variable LEGAL_EMAIL "LEGAL_EMAIL (public contact address, optional)"
fi

if [ "$staged_fly_secrets" -gt 0 ]; then
  # Staged: applied on the next deploy instead of restarting machines now.
  flyctl secrets import --app "$app" --stage <"$env_file"
  echo "$staged_fly_secrets Fly secret(s) staged for $app."
else
  echo "No Fly secret changed."
fi
echo "Done: $target configuration completed."
