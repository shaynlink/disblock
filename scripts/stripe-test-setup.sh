#!/usr/bin/env bash
# Create Disblock's products and prices in Stripe **test mode**, and let the
# customer portal switch a bot between the paid plans.
#
# Safe to run again: products have fixed ids and prices fixed lookup keys, so
# existing ones are reused. A Stripe price cannot change its amount: when one
# differs, a new price takes over its lookup key and the old one keeps serving
# the subscriptions that use it. Amounts come from section 3 of docs/v1-blueprint.md
# (crates/core/src/plans.rs), tax included.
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
# reused by lookup key and amount or created (recurring when an interval is
# given).
ensure_price() {
  local key="$1" product="$2" cents="$3" interval="${4:-}"
  local existing
  existing="$(stripe_request prices list --lookup-keys "$key" |
    jq -r --argjson cents "$cents" '.data[0] | select(.unit_amount == $cents) | .id')" || exit 1
  if [ -n "$existing" ]; then
    echo "price $key: exists ($existing)" >&2
    printf '%s\n' "$existing"
    return
  fi
  local args=(prices create --product "$product" --currency eur --unit-amount "$cents"
    -d "lookup_key=$key" -d "transfer_lookup_key=true" -d "tax_behavior=inclusive")
  if [ -n "$interval" ]; then
    args+=(-d "recurring[interval]=$interval")
  fi
  local created
  created="$(stripe_request "${args[@]}" | jq -r '.id')" || exit 1
  echo "price $key: created ($created)" >&2
  printf '%s\n' "$created"
}

# PLAN NAME MONTH_CENTS YEAR_CENTS, from the cheapest to the dearest.
plans=(
  "nano Nano 199 2000"
  "starter Starter 399 4000"
  "pro Pro 799 8000"
  "ultra Ultra 1599 16000"
  "max Max 3199 32000"
)
plan_variables=()
portal_products=()
for index in "${!plans[@]}"; do
  read -r plan name month_cents year_cents <<<"${plans[$index]}"
  product="disblock_$plan"
  ensure_product "$product" "Disblock $name"
  month="$(ensure_price "${product}_month" "$product" "$month_cents" month)"
  year="$(ensure_price "${product}_year" "$product" "$year_cents" year)"
  variable="STRIPE_PRICE_$(tr '[:lower:]' '[:upper:]' <<<"$plan")"
  plan_variables+=("${variable}_MONTH=$month" "${variable}_YEAR=$year")
  portal_products+=(
    -d "features[subscription_update][products][$index][product]=$product"
    -d "features[subscription_update][products][$index][prices][0]=$month"
    -d "features[subscription_update][products][$index][prices][1]=$year"
  )
done
ensure_product disblock_credits "Disblock credits"

credits_5="$(ensure_price disblock_credits_5 disblock_credits 500)"
credits_10="$(ensure_price disblock_credits_10 disblock_credits 1000)"
credits_20="$(ensure_price disblock_credits_20 disblock_credits 2000)"

# The server opens portal sessions with the account's default configuration:
# let it change tier between the ten subscription prices, cancel at the end of
# the period, update the card and list invoices.
portal_settings=(
  -d "features[subscription_update][enabled]=true"
  -d "features[subscription_update][default_allowed_updates][0]=price"
  -d "features[subscription_update][proration_behavior]=create_prorations"
  "${portal_products[@]}"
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

printf '%s\n' "${plan_variables[@]}"
cat <<EOF
STRIPE_PRICE_CREDITS_5=$credits_5
STRIPE_PRICE_CREDITS_10=$credits_10
STRIPE_PRICE_CREDITS_20=$credits_20
EOF
