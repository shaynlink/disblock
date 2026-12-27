/**
 * What tells assistants and their registries what Disblock offers them: the documents of
 * `/.well-known`, `/auth.md` and the tags of every page. They only name what exists: the
 * MCP server, the public API, the plugin's skills and the site's search. The OAuth metadata
 * and the MCP server's card come from the Rust server (`crates/server/src/oauth`, `mcp.rs`).
 */
import { DEFAULT_LOCALE, type Locale } from "../data/publicRoutes.ts";

export const API_REFERENCE = "https://github.com/shaynlink/disblock/blob/main/docs/api-access.md";

/** The convention the search follows, which its tags link to. */
export const AGENT_SEARCH_DOCUMENTATION =
  "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/";

export const AGENT_SEARCH_INSTRUCTIONS =
  "Search Disblock's documentation, block reference, templates, tools and blog with keywords or a question, instead of crawling pages. Results are Markdown. Any page is also served as Markdown with the header Accept: text/markdown.";

/** The address of the search, where `{query}` stands for the URL-encoded query. */
export function agentSearchUrl(siteUrl: string, locale: Locale): string {
  const language = locale === DEFAULT_LOCALE ? "" : `&lang=${locale}`;
  return `${siteUrl}/.well-known/search?q={query}${language}`;
}

/** The name and content of the `<meta>` tags that tell assistants about the search. */
export function agentSearchMeta(siteUrl: string, locale: Locale): Array<[string, string]> {
  return [
    ["agent:instructions", AGENT_SEARCH_INSTRUCTIONS],
    ["agent:endpoint", agentSearchUrl(siteUrl, locale)],
    ["agent:method", "GET"],
    ["agent:documentation", AGENT_SEARCH_DOCUMENTATION],
  ];
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** `/.well-known/api-catalog` (RFC 9727). */
export function apiCatalog(siteUrl: string): string {
  const documents = [
    { href: API_REFERENCE, type: "text/html" },
    { href: `${siteUrl}/auth.md`, type: "text/markdown" },
  ];
  return json({
    linkset: [
      {
        anchor: `${siteUrl}/api/v1`,
        "service-doc": documents,
        "service-meta": [
          {
            href: `${siteUrl}/.well-known/oauth-protected-resource/api/v1`,
            type: "application/json",
          },
        ],
        status: [{ href: `${siteUrl}/api/health`, type: "text/plain" }],
      },
      {
        anchor: `${siteUrl}/mcp`,
        "service-doc": documents,
        "service-meta": [
          { href: `${siteUrl}/mcp/server-card`, type: "application/mcp-server-card+json" },
          {
            href: `${siteUrl}/.well-known/oauth-protected-resource/mcp`,
            type: "application/json",
          },
        ],
      },
    ],
  });
}

/** `/.well-known/ai-catalog.json` (Agentic Resource Discovery). */
export function aiCatalog(siteUrl: string): string {
  const host = new URL(siteUrl).hostname;
  return json({
    specVersion: "0.9",
    host: { displayName: "Disblock" },
    entries: [
      {
        identifier: `urn:air:${host}:disblock:mcp`,
        displayName: "Disblock MCP server",
        description:
          "Read, fix, change and deploy the Discord bots of a Disblock account. The account's owner signs in and chooses the permissions.",
        type: "application/mcp-server-card+json",
        url: `${siteUrl}/mcp/server-card`,
        representativeQueries: [
          "why does my Discord bot not answer /ticket",
          "add a /rules command to my Disblock bot",
          "deploy the last version of my bot to the test server",
          "show the errors of my Discord bot this week",
        ],
      },
      {
        identifier: `urn:air:${host}:disblock:api`,
        displayName: "Disblock API",
        description:
          "The same access to a Disblock account's bots for programs, as a JSON API with OAuth or personal tokens.",
        type: "application/linkset+json",
        url: `${siteUrl}/.well-known/api-catalog`,
        representativeQueries: [
          "validate a Disblock program in continuous integration",
          "read the execution logs of a Discord bot by API",
        ],
      },
    ],
  });
}

/** A skill of `plugins/disblock/skills`: its folder's name and its SKILL.md. */
export interface SkillFile {
  name: string;
  source: string;
}

export function skillPath(name: string): string {
  return `.well-known/agent-skills/${name}/SKILL.md`;
}

function frontMatter(skill: SkillFile, field: string): string {
  const header = /^---\n([\s\S]*?)\n---\n/.exec(skill.source)?.[1] ?? "";
  const value = new RegExp(`^${field}: (.+)$`, "m").exec(header)?.[1];
  if (!value) {
    throw new Error(`The skill ${skill.name} has no ${field}`);
  }
  return value;
}

/** `/.well-known/agent-skills/index.json`: the skills of the plugin for assistants. */
export async function agentSkillsIndex(
  siteUrl: string,
  skills: readonly SkillFile[],
): Promise<string> {
  const entries = skills.map(async (skill) => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(skill.source));
    const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0"));
    return {
      name: frontMatter(skill, "name"),
      type: "skill-md",
      description: frontMatter(skill, "description"),
      url: `${siteUrl}/${skillPath(skill.name)}`,
      digest: `sha256:${hex.join("")}`,
    };
  });
  return json({
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills: await Promise.all(entries),
  });
}

/** `/auth.md`: how an assistant or a program gets access to an account's bots. */
export function authMd(siteUrl: string): string {
  return `# Disblock auth.md

How assistants and programs get access to the Discord bots of a Disblock account. Reading the
public site needs no access: search it at \`${siteUrl}/.well-known/search?q={query}\`.

Only a person can create a Disblock account, by signing in with Discord at ${siteUrl}/. That
person then approves each application and chooses its permissions and its bots. There is no
anonymous access, and no agent can register an account by itself.

## What the access opens

| Resource | For | Metadata |
| --- | --- | --- |
| \`${siteUrl}/mcp\` | Assistants, over the Model Context Protocol (Streamable HTTP) | \`${siteUrl}/.well-known/oauth-protected-resource/mcp\` |
| \`${siteUrl}/api/v1\` | Programs, as a JSON API | \`${siteUrl}/.well-known/oauth-protected-resource/api/v1\` |

An OAuth token opens the resource it was requested for. A personal token opens both.

## OAuth 2.1, for applications acting for a user

The authorization server's addresses are in
\`${siteUrl}/.well-known/oauth-authorization-server\`.

1. **Identify the application.** Use the HTTPS address of its client metadata document as
   \`client_id\`, or register it: \`POST ${siteUrl}/api/oauth/register\` with \`client_name\` and
   \`redirect_uris\`. Every client is public: there is no client secret.
2. **Ask the user.** Open \`${siteUrl}/oauth/authorize\` in their browser with
   \`response_type=code\`, a PKCE \`code_challenge\` with \`code_challenge_method=S256\`, the
   \`scope\` and the \`resource\` above.
3. **Exchange the code** within 60 seconds: \`POST ${siteUrl}/api/oauth/token\` with
   \`grant_type=authorization_code\`. The answer's \`scope\` is what the user accepted.
4. **Renew** with \`grant_type=refresh_token\`. An access token lasts 1 hour. Each refresh token
   works once: keep the new one.
5. **Disconnect** with \`POST ${siteUrl}/api/oauth/revoke\`.

## Personal token, for scripts and assistants without a browser

The user creates it on ${siteUrl}/account/api with the permissions, the
bots and the end date they choose. Never ask for it in a conversation: have the user save it as a
secret or in the assistant's settings.

## Scopes

| Scope | Allows |
| --- | --- |
| \`bots:read\` | Read bots, their programs, versions and settings |
| \`logs:read\` | Read execution history, errors and usage |
| \`programs:write\` | Save new versions, without putting them online |
| \`webhooks:manage\` | Create, change and delete outgoing webhooks |
| \`deploy:test\` | Put a version online in the test environment |
| \`deploy:production\` | Put a version online in production |

No scope gives access to Discord tokens, secret values, billing or account deletion.

## Using a token

Send \`Authorization: Bearer <token>\` with every request, never in the address. \`401\` means
that the token is missing, expired or revoked, and its \`WWW-Authenticate\` header names the
metadata to start from. \`429\` comes with \`Retry-After\`.

## More

- API reference: ${API_REFERENCE}
- Skills for assistants: ${siteUrl}/.well-known/agent-skills/index.json
- MCP server card: ${siteUrl}/mcp/server-card
`;
}
