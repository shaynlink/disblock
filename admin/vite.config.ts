import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig, lazyPlugins, loadEnv } from "vite-plus";

/**
 * Ensures `/admin` API calls fail fast if no token is configured in Node, so the
 * Vite proxy never forwards unauthenticated traffic and never exposes the token
 * to the browser bundle.
 */
function requireAdminTokenPlugin(adminToken: string): Plugin {
  return {
    name: "disblock-admin-token-guard",
    configureServer(server) {
      server.middlewares.use("/admin", (_request, response, next) => {
        if (adminToken) {
          next();
          return;
        }
        response.statusCode = 500;
        response.setHeader("Content-Type", "application/json; charset=utf-8");
        response.end(
          JSON.stringify({
            error:
              "No admin token is configured. Add ADMIN_TOKEN_LOCAL (or use `node scripts/admin.mjs <env>`) in admin/.env.local.",
          }),
        );
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "");
  const adminToken = (
    process.env.ADMIN_TOKEN ||
    env.ADMIN_TOKEN ||
    env.ADMIN_TOKEN_LOCAL ||
    ""
  ).trim();
  const proxyTarget = (process.env.ADMIN_PROXY_TARGET || "http://127.0.0.1:8081").trim();
  const host = (process.env.ADMIN_UI_HOST || "127.0.0.1").trim();
  const port = Number(process.env.ADMIN_UI_PORT || 5174);

  return {
    test: {
      include: ["src/**/*.test.{ts,tsx}"],
    },
    fmt: {},
    lint: {
      plugins: ["react", "typescript", "oxc"],
      rules: {
        "react/rules-of-hooks": "error",
        "react/only-export-components": [
          "warn",
          {
            allowConstantExport: true,
          },
        ],
        "vite-plus/prefer-vite-plus-imports": "error",
      },
      options: {
        typeAware: true,
        typeCheck: true,
      },
      jsPlugins: [
        {
          name: "vite-plus",
          specifier: "vite-plus/oxlint-plugin",
        },
      ],
    },
    plugins: lazyPlugins(() => [react(), tailwindcss(), requireAdminTokenPlugin(adminToken)]),
    server: {
      // Local development stays loopback-only. oasys.admin.hcl opts in to a
      // listener in its own VM, whose route is protected by the Oasys sign-in.
      host,
      port,
      strictPort: true,
      proxy: {
        "/admin": {
          target: proxyTarget,
          changeOrigin: false,
          configure: (proxy) => {
            proxy.on("proxyReq", (proxyReq) => {
              if (adminToken) {
                proxyReq.setHeader("Authorization", `Bearer ${adminToken}`);
              }
            });
          },
        },
      },
    },
  };
});
