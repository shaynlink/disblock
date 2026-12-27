# Admin of the production site, behind the sign-in of Oasys: `pnpm admin:production:oasys`.
# Apart from oasys.hcl, so that local development needs no production token.
project "disblock" {
  environment = "admin"
  engine      = "native"
  domain      = "disblock-admin.oasys"
  tls         = true
}

network {
  mode   = "local"
  egress = "allow-all"
}

secret "admin" {
  from_env_file = "admin/.env.local"
  keys          = ["ADMIN_TOKEN_PRODUCTION"]
}

# Opens the tunnel, and cannot manage other Fly applications.
secret "fly" {
  from_env_file = ".env"
  keys          = ["OASYS_FLY_DEPLOY_TOKEN"]
}

app "admin" {
  image    = "docker.io/library/node:26-bookworm-slim"
  port     = 5174
  route    = "admin.disblock.oasys"
  sso      = true
  env_from = ["secret.admin"]
  env = {
    ADMIN_UI_HOST                          = "0.0.0.0"
    ADMIN_UI_PORT                          = "5174"
    ADMIN_PROXY_TARGET                     = "http://production:8081"
    CHOKIDAR_USEPOLLING                    = "1"
    __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS = "admin.disblock.oasys"
    npm_config_store_dir                   = "/cache/pnpm-store"
  }

  resources {
    requests {
      cpu    = "250m"
      memory = "512Mi"
    }
    limits {
      cpu    = "2"
      memory = "2Gi"
    }
  }

  readiness {
    path = "/"
  }

  dev {
    sync   = "."
    ignore = ["*.local", ".dev", ".wrangler"]
    watch  = ["admin/package.json", "admin/pnpm-lock.yaml", "admin/vite.config.ts"]
    caches = [
      { name = "packages", mount_path = "/workspace/admin/node_modules" },
      { name = "pnpm", mount_path = "/cache" },
    ]
    install = [
      "bash", "-lc",
      "cd /workspace/admin && npm install --global --no-fund --no-audit \"pnpm@$(node -p 'require(\"./package.json\").devEngines.packageManager.version')\" && pnpm install --frozen-lockfile",
    ]
    # Vite adds the token to the requests it forwards: the browser never gets it.
    run = ["bash", "-lc", "cd /workspace/admin && ADMIN_TOKEN=\"$ADMIN_TOKEN_PRODUCTION\" exec pnpm exec vp dev --strictPort"]
  }
}

# The production admin listener is private: WireGuard reaches it through Fly.
app "production" {
  image    = "docker.io/library/buildpack-deps:bookworm-curl"
  port     = 8081
  env_from = ["secret.fly"]

  resources {
    requests {
      cpu    = "50m"
      memory = "128Mi"
    }
    limits {
      cpu    = "1"
      memory = "512Mi"
    }
  }

  dev {
    sync   = "."
    ignore = ["*.local", ".dev", ".wrangler"]
    watch  = ["oasys.admin.hcl"]
    caches = [
      { name = "flyctl", mount_path = "/cache" },
    ]
    # Fly's own image is for Intel only.
    install = [
      "bash", "-euo", "pipefail", "-c",
      "archive=/cache/flyctl-0.5.42.tar.gz; sum=5051072d31c00eca513ede9fb9ec78b5de8c2c1e8ffba0755e19d5abe8a67e27; check() { echo \"$sum  $archive\" | sha256sum --check --status; }; check || curl --fail --silent --show-error --location --output $archive https://github.com/superfly/flyctl/releases/download/v0.5.42/flyctl_0.5.42_Linux_arm64.tar.gz; check; tar --extract --gzip --file $archive --directory /usr/local/bin flyctl",
    ]
    run = ["bash", "-c", "FLY_ACCESS_TOKEN=\"$OASYS_FLY_DEPLOY_TOKEN\" exec flyctl proxy 8081:8081 --app disblock-api --bind-addr 0.0.0.0 --quiet"]
  }
}
