/**
 * The tools of the public pages for the assistant of the visitor's browser: find a page and
 * read it. Both ask the Worker, which searches the site and holds every page as Markdown.
 */
import { DEFAULT_LOCALE, type Locale } from "../data/publicRoutes.ts";
import type { PageTool } from "./pageTools.ts";

async function markdownAt(address: URL, signal: AbortSignal | undefined): Promise<string> {
  const response = await fetch(address, { headers: { accept: "text/markdown" }, signal });
  const isMarkdown = response.headers.get("content-type")?.startsWith("text/markdown") ?? false;
  if (!response.ok || !isMarkdown) {
    throw new Error(
      `Disblock has no Markdown at ${address.pathname}. Take a path from search_disblock.`,
    );
  }
  return response.text();
}

function textInput(input: Record<string, unknown>, name: string): string {
  const value = input[name];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Send ${name} as text.`);
  }
  return value.trim();
}

const MARKDOWN_OUTPUT = {
  type: "object",
  properties: { markdown: { type: "string" } },
  required: ["markdown"],
};

export function siteTools(locale: Locale): PageTool[] {
  return [
    {
      name: "search_disblock",
      title: "Search Disblock",
      description:
        "Search the documentation, block reference, templates, free tools, prices and blog of Disblock, the visual Discord bot builder. Returns the best passages with the address of their page.",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: `Keywords or a question, in ${locale === "fr" ? "French" : "English"}.`,
          },
        },
        required: ["query"],
      },
      outputSchema: MARKDOWN_OUTPUT,
      effect: "none",
      untrustedOutput: false,
      execute: async (input, signal) => {
        const address = new URL("/.well-known/search", window.location.origin);
        address.searchParams.set("q", textInput(input, "query"));
        if (locale !== DEFAULT_LOCALE) {
          address.searchParams.set("lang", locale);
        }
        return { markdown: await markdownAt(address, signal) };
      },
    },
    {
      name: "read_disblock_page",
      title: "Read a Disblock page",
      description:
        "Read a public page of Disblock as Markdown, without opening it, such as /pricing/ or /docs/triggers/.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "The page's path or address on this site." },
        },
        required: ["path"],
      },
      outputSchema: MARKDOWN_OUTPUT,
      effect: "none",
      untrustedOutput: false,
      execute: async (input, signal) => {
        const address = new URL(textInput(input, "path"), window.location.origin);
        if (address.origin !== window.location.origin) {
          throw new Error("Only pages of this site can be read.");
        }
        return { markdown: await markdownAt(address, signal) };
      },
    },
  ];
}
