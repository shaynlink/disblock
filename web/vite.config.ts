import { CHANGELOG_FEEDS } from "./src/data/changelogFeed.ts";
import releases from "../releases.json" with { type: "json" };
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import { type Plugin, createServer, defineConfig, lazyPlugins } from "vite-plus";

// The prerenderer and the browser must see exactly the same published versions.
const dates: Record<string, string> = JSON.parse(process.env.DISBLOCK_RELEASE_DATES ?? "{}");
const preview = process.env.DISBLOCK_PREVIEW_RELEASES === "1";
const visible = releases.filter(({ version }) => preview || dates[version]);
const releaseVersion = visible[0]?.version ?? "none";
const releaseDefines = {
  __RELEASES__: JSON.stringify(
    visible.map(({ version }) => ({
      version,
      slug: `release-${version.replaceAll(".", "-")}`,
      publishedAt: dates[version] ?? new Date().toISOString(),
    })),
  ),
  __RELEASES_EN__: JSON.stringify(visible.map((entry) => entry.en)),
  __RELEASES_FR__: JSON.stringify(visible.map((entry) => entry.fr)),
};

/** The modules of `src/seo` the build runs, loaded through Vite's SSR loader. */
interface SeoModules {
  publicPageEntries: () => Array<{ page: string; locale: string }>;
  pageFilePath: (locale: string, page: string) => string;
  generatedOgImagePath: (locale: string, page: string) => string | null;
  pageDocument: (
    indexHtml: string,
    siteUrl: string,
    locale: string,
    page: string,
    assets: {
      chunksOf: (source: string) => readonly string[];
      fontUrl: (file: string) => string;
    },
  ) => Promise<string>;
  notFoundFilePath: (locale: string) => string;
  notFoundDocument: (
    indexHtml: string,
    locale: string,
    assets: {
      chunksOf: (source: string) => readonly string[];
      fontUrl: (file: string) => string;
    },
  ) => Promise<string>;
  sitemapXml: (siteUrl: string) => string;
  SUPPORTED_LOCALES: readonly string[];
  CHANGELOG_FEEDS: Readonly<Record<string, string>>;
  rssFilePath: (locale: string, feed?: "changelog") => string;
  rssXml: (siteUrl: string, locale: string, feed?: "changelog") => string;
  robotsTxt: (siteUrl: string) => string;
  llmsTxt: (siteUrl: string) => string;
  llmsFullTxt: (siteUrl: string) => string;
  markdownFilePath: (locale: string, page: string) => string;
  pageMarkdown: (html: string, siteUrl: string, locale: string, page: string) => string;
  siteSearchIndexPath: (locale: string) => string;
  siteSearchIndex: (locale: string, markdownOf: (locale: string, page: string) => string) => string;
  apiCatalog: (siteUrl: string) => string;
  aiCatalog: (siteUrl: string) => string;
  authMd: (siteUrl: string) => string;
  skillPath: (name: string) => string;
  agentSkillsIndex: (
    siteUrl: string,
    skills: Array<{ name: string; source: string }>,
  ) => Promise<string>;
  OG_FONT_FILES: readonly string[];
  appLoaderScript: () => string;
  securityHeadersRule: (sources: {
    appLoaderScript: string;
    posthogHost?: string;
    sentryDsn?: string;
    storageEndpoint?: string;
  }) => Promise<string>;
  securityTxt: (siteUrl: string, email: string, builtAt: Date) => string;
  contactEmail: (value: string | undefined) => string | null;
  createOgRenderer: (
    fonts: Uint8Array[],
  ) => Promise<(locale: string, page: string) => Promise<Uint8Array>>;
}

/**
 * Modules a public page must never load before it renders: the editor's validator and
 * code generator, the app's whole copy, Blockly and the WebAssembly database. A page
 * that pulls one of them in fails the build, so the public site stays light.
 */
const EDITOR_ONLY_MODULES: ReadonlyArray<{ name: string; test: RegExp }> = [
  { name: "src/blocks/validate.ts", test: /\/src\/blocks\/validate\.ts$/ },
  { name: "src/blocks/generate.ts", test: /\/src\/blocks\/generate\.ts$/ },
  { name: "src/lib/i18nCopy.ts", test: /\/src\/lib\/i18nCopy\.ts$/ },
  { name: "blockly", test: /\/node_modules\/blockly\// },
  { name: "@liliadb/wasm", test: /\/node_modules\/@liliadb\/wasm\// },
];

/** The headers a `_headers` file gives every path: the lines under its `/*` rules. */
function headersForEveryPath(rules: string): Array<[string, string]> {
  const headers: Array<[string, string]> = [];
  let everyPath = false;
  for (const line of rules.split("\n")) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) {
      continue;
    }
    if (!/^\s/.test(line)) {
      everyPath = line.trim() === "/*";
      continue;
    }
    const separator = line.indexOf(":");
    if (everyPath && separator > 0) {
      headers.push([line.slice(0, separator).trim(), line.slice(separator + 1).trim()]);
    }
  }
  return headers;
}

/** The skills of the plugin for assistants, which the site publishes too. */
async function pluginSkills(rootDir: string): Promise<Array<{ name: string; source: string }>> {
  const folder = path.resolve(rootDir, "../plugins/disblock/skills");
  const names = (await fs.readdir(folder)).sort();
  return Promise.all(
    names.map(async (name) => ({
      name,
      source: await fs.readFile(path.join(folder, name, "SKILL.md"), "utf8"),
    })),
  );
}

function disblockSeoPlugin(): Plugin {
  let isBuild = false;
  let rootDir = process.cwd();
  let outDir = "dist";
  let base = "/";
  /** The bundle's chunks by file name: their static imports and the modules they hold. */
  const chunks = new Map<string, { imports: readonly string[]; moduleIds: readonly string[] }>();
  /** The file names of the bundle's other files: stylesheets, fonts, images. */
  const assetFiles: string[] = [];
  const siteUrl = (process.env.VITE_SITE_URL || "https://disblock.org").replace(/\/+$/, "");
  /** The `VITE_` variables the app is built with, from the environment and `.env` files. */
  let appEnv: Record<string, string | undefined> = {};

  return {
    name: "disblock-seo-prerender",
    configResolved(config) {
      isBuild = config.command === "build";
      rootDir = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
      base = config.base;
      appEnv = config.env;
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === "chunk") {
          chunks.set(output.fileName, {
            imports: output.imports,
            moduleIds: output.moduleIds,
          });
        } else {
          assetFiles.push(output.fileName);
        }
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split("?")[0] ?? "";
        if (!pathname.endsWith("/rss.xml")) return next();
        Promise.all([
          server.ssrLoadModule("/src/seo/rss.ts"),
          server.ssrLoadModule("/src/i18n/locales.ts"),
        ])
          .then(([{ rssFilePath, rssXml }, { SUPPORTED_LOCALES }]) => {
            for (const locale of SUPPORTED_LOCALES) {
              for (const feed of ["blog", "changelog"]) {
                if (pathname === `/${rssFilePath(locale, feed)}`) {
                  if (feed === "changelog") {
                    response.setHeader("X-Disblock-Version", releaseVersion);
                  }
                  response.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
                  response.end(rssXml(siteUrl, locale, feed));
                  return;
                }
              }
            }
            next();
          })
          .catch(next);
      });
    },
    // `vp preview` answers `.txt` files without a charset, like Cloudflare's static
    // assets: say they are UTF-8, as the Worker does in production. It also sends the
    // headers `dist/_headers` gives every path, so the built site runs under its
    // Content-Security-Policy.
    configurePreviewServer(server) {
      server.middlewares.use((_request, response, next) => {
        fs.readFile(path.join(outDir, "_headers"), "utf8").then(
          (rules) => {
            for (const [name, value] of headersForEveryPath(rules)) {
              response.setHeader(name, value);
            }
            next();
          },
          () => next(),
        );
      });
      server.middlewares.use((request, response, next) => {
        const pathname = decodeURIComponent(request.url?.split("?")[0] ?? "");
        const file = path.resolve(outDir, `.${pathname}`);
        if (!pathname.endsWith(".txt") || !file.startsWith(`${outDir}${path.sep}`)) {
          next();
          return;
        }
        fs.readFile(file).then(
          (body) => {
            response.setHeader("Content-Type", "text/plain; charset=utf-8");
            response.end(body);
          },
          () => next(),
        );
      });
    },
    transformIndexHtml(html) {
      return html.replaceAll("https://disblock.org", siteUrl);
    },
    async closeBundle() {
      if (!isBuild) {
        return;
      }

      const server = await createServer({
        root: rootDir,
        configFile: false,
        define: releaseDefines,
        plugins: [react()],
        appType: "custom",
        logLevel: "silent",
        optimizeDeps: { noDiscovery: true },
      });

      try {
        const seo = {
          ...(await server.ssrLoadModule("/src/seo/build.ts")),
          ...(await server.ssrLoadModule("/src/seo/llms.ts")),
          ...(await server.ssrLoadModule("/src/seo/markdown.ts")),
          ...(await server.ssrLoadModule("/src/seo/agents.ts")),
          ...(await server.ssrLoadModule("/src/search/siteSearch.ts")),
          ...(await server.ssrLoadModule("/src/seo/ogImage.ts")),
          ...(await server.ssrLoadModule("/src/seo/appLoader.ts")),
          ...(await server.ssrLoadModule("/src/seo/securityHeaders.ts")),
          ...(await server.ssrLoadModule("/src/i18n/locales.ts")),
          ...(await server.ssrLoadModule("/src/seo/securityTxt.ts")),
          ...(await server.ssrLoadModule("/src/data/supportLinks.ts")),
          ...(await server.ssrLoadModule("/src/data/changelogFeed.ts")),
        } as SeoModules;
        const indexHtml = await fs.readFile(path.join(outDir, "index.html"), "utf8");
        /** The URLs of the chunk holding `source` and of every chunk it imports statically. */
        const chunksOf = (source: string): string[] => {
          const moduleId = path.resolve(rootDir, source);
          const root = [...chunks].find(([, chunk]) => chunk.moduleIds.includes(moduleId))?.[0];
          if (!root) {
            throw new Error(`No chunk was built for ${source}`);
          }
          const found = new Set<string>();
          const pending = [root];
          for (let fileName = pending.pop(); fileName; fileName = pending.pop()) {
            if (!found.has(fileName)) {
              found.add(fileName);
              pending.push(...(chunks.get(fileName)?.imports ?? []));
            }
          }
          for (const fileName of found) {
            const moduleIds = chunks.get(fileName)?.moduleIds ?? [];
            for (const { name, test } of EDITOR_ONLY_MODULES) {
              const moduleId = moduleIds.find((id) => test.test(id));
              if (moduleId) {
                throw new Error(
                  `${source} preloads ${fileName}, which holds ${name} (${moduleId}): public pages must stay free of editor code`,
                );
              }
            }
          }
          return [...found].map((fileName) => `${base}${fileName}`);
        };
        /** The URL of the font `file`, named after it with a hash: `${file}-<hash>.woff2`. */
        const fontUrl = (file: string): string => {
          const fileName = assetFiles.find((name) =>
            new RegExp(`(?:^|/)${file}-[\\w-]+\\.woff2$`).test(name),
          );
          if (!fileName) {
            throw new Error(`No font file was built for ${file}`);
          }
          return `${base}${fileName}`;
        };
        const require = createRequire(path.join(rootDir, "package.json"));
        const renderOgImage = await seo.createOgRenderer(
          await Promise.all(seo.OG_FONT_FILES.map((file) => fs.readFile(require.resolve(file)))),
        );
        const write = async (relPath: string, data: string | Uint8Array) => {
          const target = path.join(outDir, relPath);
          await fs.mkdir(path.dirname(target), { recursive: true });
          await fs.writeFile(target, data);
        };

        const markdown = new Map<string, string>();
        for (const { page, locale } of seo.publicPageEntries()) {
          const html = await seo.pageDocument(indexHtml, siteUrl, locale, page, {
            chunksOf,
            fontUrl,
          });
          await write(seo.pageFilePath(locale, page), html);
          const markdownFile = seo.markdownFilePath(locale, page);
          const text = seo.pageMarkdown(html, siteUrl, locale, page);
          markdown.set(markdownFile, text);
          await write(markdownFile, text);
          const ogImagePath = seo.generatedOgImagePath(locale, page);
          if (ogImagePath) {
            await write(ogImagePath, await renderOgImage(locale, page));
          }
        }

        await write("robots.txt", seo.robotsTxt(siteUrl));
        await write("sitemap.xml", seo.sitemapXml(siteUrl));
        for (const locale of seo.SUPPORTED_LOCALES) {
          await write(
            seo.notFoundFilePath(locale),
            await seo.notFoundDocument(indexHtml, locale, { chunksOf, fontUrl }),
          );
          await write(seo.rssFilePath(locale), seo.rssXml(siteUrl, locale));
          await write(
            seo.siteSearchIndexPath(locale),
            seo.siteSearchIndex(
              locale,
              (language, page) => markdown.get(seo.markdownFilePath(language, page)) ?? "",
            ),
          );
        }
        for (const locale of Object.keys(seo.CHANGELOG_FEEDS)) {
          await write(
            seo.rssFilePath(locale, "changelog"),
            seo.rssXml(siteUrl, locale, "changelog"),
          );
        }
        await write("llms.txt", seo.llmsTxt(siteUrl));
        await write("llms-full.txt", seo.llmsFullTxt(siteUrl));
        await write("auth.md", seo.authMd(siteUrl));
        await write(".well-known/api-catalog", seo.apiCatalog(siteUrl));
        await write(".well-known/ai-catalog.json", seo.aiCatalog(siteUrl));
        const email = seo.contactEmail(appEnv.VITE_LEGAL_EMAIL);
        if (email) {
          await write(".well-known/security.txt", seo.securityTxt(siteUrl, email, new Date()));
        }
        const skills = await pluginSkills(rootDir);
        for (const skill of skills) {
          await write(seo.skillPath(skill.name), skill.source);
        }
        await write(
          ".well-known/agent-skills/index.json",
          await seo.agentSkillsIndex(siteUrl, skills),
        );

        // Every page starts the app with the one script the policy allows by hash.
        const appLoaderScript = seo.appLoaderScript();
        for (const { page, locale } of seo.publicPageEntries()) {
          const html = await fs.readFile(path.join(outDir, seo.pageFilePath(locale, page)), "utf8");
          if (!html.includes(`<script>${appLoaderScript}</script>`)) {
            throw new Error(
              `${seo.pageFilePath(locale, page)} does not start the app with the hashed loader`,
            );
          }
        }
        const posthogKey = appEnv.VITE_POSTHOG_KEY?.trim();
        const headers = await fs.readFile(path.join(outDir, "_headers"), "utf8");
        // A visible tab can check the current version without downloading the archive.
        const releaseHeaders = Object.values(CHANGELOG_FEEDS)
          .map((path) => `${path}\n  X-Disblock-Version: ${releaseVersion}`)
          .join("\n\n");
        await write(
          "_headers",
          `${headers.trimEnd()}\n\n${releaseHeaders}\n\n${await seo.securityHeadersRule({
            appLoaderScript,
            posthogHost: posthogKey
              ? appEnv.VITE_POSTHOG_HOST?.trim() || "https://eu.i.posthog.com"
              : undefined,
            sentryDsn: appEnv.VITE_SENTRY_DSN?.trim() || undefined,
            storageEndpoint: appEnv.VITE_R2_ENDPOINT?.trim() || undefined,
          })}`,
        );
      } finally {
        await server.close();
      }
    },
  };
}

/**
 * Leaves closing idle connections to the client. The Oasys gateway reaches the dev server
 * through `kubectl port-forward`, which does not relay a close made by the server: with
 * Node's default of 5 s, the gateway then reuses a dead connection and the page hangs.
 */
function devKeepAlivePlugin(): Plugin {
  return {
    name: "disblock-dev-keep-alive",
    apply: "serve",
    configureServer({ httpServer }) {
      if (httpServer && "keepAliveTimeout" in httpServer) {
        httpServer.keepAliveTimeout = 0;
      }
    },
  };
}

/**
 * Reloads the page when a module the blocks are registered from changes. Blockly keeps its
 * registries across a hot update and refuses a name it already holds, so running these modules
 * a second time breaks the editor.
 */
function blocklyReloadPlugin(): Plugin {
  const registersBlocks = /\/src\/blocks\/blocks\.ts$/;
  return {
    name: "disblock-blockly-reload",
    apply: "serve",
    hotUpdate({ modules }) {
      if (this.environment.name !== "client") {
        return;
      }
      const reached = new Set(modules);
      for (const module of reached) {
        if (module.file && registersBlocks.test(module.file)) {
          this.environment.hot.send({ type: "full-reload" });
          return [];
        }
        for (const importer of module.importers) {
          reached.add(importer);
        }
      }
    },
  };
}

const MOCK_FILE_MAX_BYTES = 4 * 1024 * 1024;
const MOCK_FILES = 50;

/**
 * The storage of the Cloud for `?mock=1`: takes the images the page uploads, as R2 does, and
 * serves them where the API would. In memory, for as long as the dev server runs. Images it
 * does not hold are left to the API.
 */
function mockStoragePlugin(): Plugin {
  const files = new Map<string, { type: string; body: Buffer }>();
  return {
    name: "disblock-mock-storage",
    apply: "serve",
    configureServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        const { pathname } = new URL(request.url ?? "/", "http://localhost");
        const stored = /^\/api\/bots\/[^/]+\/media\/([0-9a-f-]{36})\/file$/.exec(pathname);
        const file = stored && files.get(stored[1]);
        if (request.method === "GET" && file) {
          response.setHeader("Content-Type", file.type);
          response.setHeader("X-Content-Type-Options", "nosniff");
          response.end(file.body);
          return;
        }
        const uploaded = /^\/mock-storage\/([0-9a-f-]{36})$/.exec(pathname);
        if (request.method !== "PUT" || !uploaded) {
          next();
          return;
        }
        const type = request.headers["content-type"] ?? "";
        const chunks: Buffer[] = [];
        let bytes = 0;
        request.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes <= MOCK_FILE_MAX_BYTES) {
            chunks.push(chunk);
          }
        });
        request.on("end", () => {
          if (bytes > MOCK_FILE_MAX_BYTES || !/^image\/(webp|png|jpeg)$/.test(type)) {
            response.statusCode = 400;
          } else {
            files.set(uploaded[1], { type, body: Buffer.concat(chunks) });
            const [oldest] = files.keys();
            if (files.size > MOCK_FILES) {
              files.delete(oldest);
            }
          }
          response.end();
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  define: releaseDefines,
  test: {
    include: ["src/**/*.test.{ts,tsx}", "worker/**/*.test.ts", "scripts/**/*.test.ts"],
  },
  fmt: {
    ignorePatterns: ["worker/worker-configuration.d.ts"],
  },
  lint: {
    // Generated by `wrangler types`.
    ignorePatterns: ["worker/worker-configuration.d.ts"],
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
  plugins: lazyPlugins(() => [
    react(),
    tailwindcss(),
    disblockSeoPlugin(),
    devKeepAlivePlugin(),
    blocklyReloadPlugin(),
    mockStoragePlugin(),
    // Release and source maps upload, only when CI provides an auth token.
    ...(process.env.SENTRY_AUTH_TOKEN
      ? [
          sentryVitePlugin({
            org: process.env.SENTRY_ORG ?? "nvbes",
            project: process.env.SENTRY_PROJECT ?? "disblock-web",
            authToken: process.env.SENTRY_AUTH_TOKEN,
            release: { name: process.env.VITE_RELEASE_VERSION, setCommits: { auto: true } },
            sourcemaps: { filesToDeleteAfterUpload: ["./dist/**/*.map"] },
            telemetry: false,
          }),
        ]
      : []),
  ]),
  // The editor's word vectors (`src/search/wordVectors.bin`), fetched as a hashed asset.
  assetsInclude: ["**/*.bin"],
  build: {
    // Only built when they go to Sentry, which deletes them once uploaded:
    // a build without the token never writes maps that could be served.
    sourcemap: process.env.SENTRY_AUTH_TOKEN ? "hidden" : false,
    // Blockly alone weighs ~900 kB and is only loaded by the editor page.
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react-vendor",
              test: /node_modules\/(?:react|react-dom|react-router)\//,
              priority: 30,
            },
            {
              name: "sentry",
              // Replay stays out: `sentry.ts` loads it on its own once the page is idle.
              test: /node_modules\/@sentry\/(?!replay)/,
              priority: 25,
            },
            {
              name: "icons",
              test: /node_modules\/lucide-react\//,
              priority: 20,
            },
            {
              name: "blockly",
              test: /node_modules\/blockly\//,
              priority: 15,
            },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    // Pre-bundled at startup: the editor only imports LiliaDB lazily, and discovering it
    // mid-session would make the dev server reload the page.
    include: ["@liliadb/wasm", "@liliadb/wasm/worker"],
  },
  server: {
    // The Rust API, as Cloudflare routes /api in production. It is another pod on Oasys.
    proxy: {
      "/api": process.env.API_ORIGIN ?? "http://localhost:8080",
      "/interactions": process.env.API_ORIGIN ?? "http://localhost:8080",
      "^/mcp$": process.env.API_ORIGIN ?? "http://localhost:8080",
      "/.well-known/oauth-": process.env.API_ORIGIN ?? "http://localhost:8080",
    },
  },
});
