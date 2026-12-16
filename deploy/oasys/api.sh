#!/usr/bin/env bash
# API container: build, migrate, serve, and start again whenever the sources change.
# A failed build leaves the running server in place and waits for the next change.
set -uo pipefail
cd /workspace

# Oasys points SSL_CERT_FILE at its local CA alone: crates.io and Discord need the public ones.
export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
export CARGO_HOME=/cache/cargo CARGO_TARGET_DIR=/cache/target
export CARGO_PROFILE_DEV_DEBUG=line-tables-only RUST_BACKTRACE=1
# Queries are checked against .sqlx, as in the Dockerfile and in CI.
export SQLX_OFFLINE=true
export MIGRATION_DATABASE_URL="$DATABASE_URL"
host="$(rustc --print host-tuple)"

# The share sends no file events: compare sizes and dates instead.
fingerprint() {
  find Cargo.toml Cargo.lock discord-capabilities.json crates migrations .sqlx \
    -type f -printf '%p %s %T@\n' 2>/dev/null | sort | sha256sum
}

server=
stop_server() {
  if [[ -n "$server" ]]; then
    kill -TERM "$server" 2>/dev/null
    wait "$server" 2>/dev/null
    server=
  fi
}
trap 'stop_server; exit 0' TERM INT

built=
while true; do
  current="$(fingerprint)"
  if [[ "$current" != "$built" ]]; then
    built="$current"
    echo "[dev] building disblock-server"
    if ! cargo fetch --locked --target "$host"; then
      # Not a matter of sources: the network may still be starting with the cluster.
      echo "[dev] dependencies unavailable: trying again in 5 s"
      built=
      sleep 5
    elif cargo build --locked -p disblock-server; then
      stop_server
      # Not the build's output path: the next build would replace a running binary.
      install -m 755 /cache/target/debug/disblock-server /cache/disblock-server
      if /cache/disblock-server migrate; then
        /cache/disblock-server &
        server=$!
      else
        echo "[dev] migration failed: trying again in 5 s"
        built=
        sleep 5
      fi
    else
      echo "[dev] build failed: the previous server keeps running"
    fi
  fi
  if [[ -n "$server" ]] && ! kill -0 "$server" 2>/dev/null; then
    wait "$server"
    echo "[dev] server exited with status $?: starting it again in 5 s"
    server=
    built=
    sleep 5
  fi
  sleep 1 &
  wait $!
done
