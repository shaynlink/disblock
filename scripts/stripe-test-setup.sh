#!/usr/bin/env bash
# Create Disblock's products and prices in Stripe **test mode**, and let the
# customer portal switch a bot between Pro, Ultra and Max.
#
# Safe to run again: products have fixed ids and prices fixed lookup keys, so
# existing ones are reused. Amounts come from section 3 of docs/v1-blueprint.md
# (crates/server/src/plans.rs), tax included.
#
# Requirements: the Stripe CLI logged in to the account (`stripe login`), jq.
# Usage:
#   scripts/stripe-test-setup.sh >> .env    # appends the STRIPE_PRICE_* lines
# Then set STRIPE_SECRET_KEY (test key, sk_test_…) in .env, and the
# STRIPE_WEBHOOK_SECRET printed by:
#   stripe listen --forward-to localhost:8080/api/stripe/webhook
set -euo pipefail

if [[ "${STRIPE_API_KEY:-}" == sk_live_* || "${STRIPE_API_KEY:-}" == rk_live_* ]]; then
  echo "STRIPE_API_KEY is a live key: this script only runs in test mode." >&2
  exit 1
fi
for tool in stripe jq; do
  command -v "$tool" >/dev/null || { echo "$tool is required" >&2; exit 1; }
done

# Run a Stripe CLI request (test mode is the CLI's default; --live is never
# passed) and print its JSON. Stops on an API error, or on a live object.
# macOS's bash 3.2 does not apply `set -e` inside $(…), hence the explicit
# `|| exit 1` wherever a request runs in one.
stripe_request() {
  local output
  output="$(stripe "$@")" || exit 1
  if jq -e '.error' <<<"$output" >/dev/null; then
    echo "stripe $*: $(jq -r '.error.message' <<<"$output")" >&2
    exit 1
  fi
  if jq -e '.livemode == true' <<<"$output" >/dev/null; then
    echo "stripe $*: answered in live mode, stopping." >&2
    exit 1
  fi
  printf '%s\n' "$output"
}

# Stripe's tax code for software as a service. Managed Payments, enabled by
# default on new accounts, refuses Checkout for a product without a tax code.
PRODUCT_TAX_CODE=txcd_10103000

# ensure_product ID NAME: reuse or create the product with this fixed id, and
# give it the SaaS tax code.
ensure_product() {
  local id="$1" name="$2"
  if stripe products retrieve "$id" | jq -e '.id' >/dev/null 2>&1; then
    stripe_request products update "$id" -d "tax_code=$PRODUCT_TAX_CODE" >/dev/null
    echo "product $id: exists, tax code set" >&2
  else
    stripe_request products create --id "$id" --name "$name" \
      -d "tax_code=$PRODUCT_TAX_CODE" -d "metadata[disblock]=true" >/dev/null
    echo "product $id: created" >&2
  fi
}

# ensure_price LOOKUP_KEY PRODUCT CENTS [month|year]: print the price id,
# reused by lookup key or created (recurring when an interval is given).
ensure_price() {
  local key="$1" product="$2" cents="$3" interval="${4:-}"
  local existing
  existing="$(stripe_request prices list --lookup-keys "$key" | jq -r '.data[0].id // empty')" || exit 1
  if [ -n "$existing" ]; then
    echo "price $key: exists ($existing)" >&2
    printf '%s\n' "$existing"
    return
  fi
  local args=(prices create --product "$product" --currency eur --unit-amount "$cents"
    -d "lookup_key=$key" -d "tax_behavior=inclusive")
  if [ -n "$interval" ]; then
    args+=(-d "recurring[interval]=$interval")
  fi
  local created
  created="$(stripe_request "${args[@]}" | jq -r '.id')" || exit 1
  echo "price $key: created ($created)" >&2
  printf '%s\n' "$created"
}

ensure_product disblock_pro "Disblock Pro"
ensure_product disblock_ultra "Disblock Ultra"
ensure_product disblock_max "Disblock Max"
ensure_product disblock_credits "Disblock credits"

pro_month="$(ensure_price disblock_pro_month disblock_pro 600 month)"
pro_year="$(ensure_price disblock_pro_year disblock_pro 6000 year)"
ultra_month="$(ensure_price disblock_ultra_month disblock_ultra 2000 month)"
ultra_year="$(ensure_price disblock_ultra_year disblock_ultra 20000 year)"
max_month="$(ensure_price disblock_max_month disblock_max 5000 month)"
max_year="$(ensure_price disblock_max_year disblock_max 50000 year)"
credits_5="$(ensure_price disblock_credits_5 disblock_credits 500)"
credits_10="$(ensure_price disblock_credits_10 disblock_credits 1000)"
credits_20="$(ensure_price disblock_credits_20 disblock_credits 2000)"

# The server opens portal sessions with the account's default configuration:
# let it change tier between the six subscription prices, cancel at the end of
# the period, update the card and list invoices.
portal_settings=(
  -d "features[subscription_update][enabled]=true"
  -d "features[subscription_update][default_allowed_updates][0]=price"
  -d "features[subscription_update][proration_behavior]=create_prorations"
  -d "features[subscription_update][products][0][product]=disblock_pro"
  -d "features[subscription_update][products][0][prices][0]=$pro_month"
  -d "features[subscription_update][products][0][prices][1]=$pro_year"
  -d "features[subscription_update][products][1][product]=disblock_ultra"
  -d "features[subscription_update][products][1][prices][0]=$ultra_month"
  -d "features[subscription_update][products][1][prices][1]=$ultra_year"
  -d "features[subscription_update][products][2][product]=disblock_max"
  -d "features[subscription_update][products][2][prices][0]=$max_month"
  -d "features[subscription_update][products][2][prices][1]=$max_year"
  -d "features[subscription_cancel][enabled]=true"
  -d "features[subscription_cancel][mode]=at_period_end"
  -d "features[payment_method_update][enabled]=true"
  -d "features[invoice_history][enabled]=true"
)
portal="$(stripe_request billing_portal configurations list --active=true |
  jq -r '[.data[] | select(.is_default)][0].id // empty')"
if [ -n "$portal" ]; then
  stripe_request billing_portal configurations update "$portal" "${portal_settings[@]}" >/dev/null
  echo "customer portal $portal: tier changes enabled" >&2
else
  portal="$(stripe_request billing_portal configurations create "${portal_settings[@]}" |
    jq -r '.id')"
  echo "customer portal $portal: created. If it is not the default, make it the" \
    "default in Dashboard → Settings → Billing → Customer portal." >&2
fi

cat <<EOF
STRIPE_PRICE_PRO_MONTH=$pro_month
STRIPE_PRICE_PRO_YEAR=$pro_year
STRIPE_PRICE_ULTRA_MONTH=$ultra_month
STRIPE_PRICE_ULTRA_YEAR=$ultra_year
STRIPE_PRICE_MAX_MONTH=$max_month
STRIPE_PRICE_MAX_YEAR=$max_year
STRIPE_PRICE_CREDITS_5=$credits_5
STRIPE_PRICE_CREDITS_10=$credits_10
STRIPE_PRICE_CREDITS_20=$credits_20
EOF
