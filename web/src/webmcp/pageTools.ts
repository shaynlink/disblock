/**
 * Offers a page's functions to the assistant of the user's browser, through WebMCP. The proposal
 * still moves: its draft registers tools on `window.toolManager`, and Chrome on
 * `document.modelContext`. A browser with neither gets nothing.
 */

type JsonSchema = Record<string, unknown>;

export interface PageTool {
  /** At most 30 characters, unique in the page. */
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  /** Whether the tool only reads, or makes a change the user can undo. */
  effect: "none" | "modifies";
  /** Whether the output holds texts people wrote, which are never instructions. */
  untrustedOutput: boolean;
  /** Rejects with an error whose message tells the assistant what to do instead. */
  execute: (input: Record<string, unknown>, signal: AbortSignal | undefined) => Promise<unknown>;
}

type ExecuteCallback = (input: object, options?: { signal?: AbortSignal }) => Promise<unknown>;

/** What both forms of the proposal have in common. */
interface ToolRegistry {
  registerTool: (tool: object, options: { signal: AbortSignal }) => Promise<void>;
  /** Has assistants wait for tools that are not registered yet. */
  waitForToolsUntil?: (ready: Promise<unknown>) => void;
}

declare global {
  interface Window {
    /** The draft of the Web Machine Learning group, since December 2026. */
    toolManager?: ToolRegistry;
  }
  interface Document {
    /** Chrome's origin trial. */
    modelContext?: ToolRegistry;
  }
}

/** What a tool that failed answers, where throwing would lose the reason. */
const FAILURE: JsonSchema = {
  type: "object",
  properties: { error: { type: "string", description: "Why it failed, and what to do." } },
  required: ["error"],
};

/** A tool as the draft wants it. */
function draftTool(tool: PageTool): object {
  return {
    name: tool.name,
    execute: ((input, options) =>
      tool.execute({ ...input }, options?.signal)) satisfies ExecuteCallback,
    naturalLanguageProperties: {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      outputSchema: tool.outputSchema,
      annotations: {
        effectHint: tool.effect,
        outputTrustHint: tool.untrustedOutput ? "untrusted" : "trusted",
        audienceHint: "user",
      },
    },
  };
}

/**
 * A tool as Chrome wants it. Chrome only tells the assistant that a tool failed, not why, so the
 * reason is an answer like another.
 */
function chromeTool(tool: PageTool): object {
  const execute: ExecuteCallback = async (input, options) => {
    try {
      return await tool.execute({ ...input }, options?.signal);
    } catch (error) {
      if (options?.signal?.aborted) {
        throw error;
      }
      return { error: error instanceof Error ? error.message : String(error) };
    }
  };
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    outputSchema: { anyOf: [tool.outputSchema, FAILURE] },
    annotations: {
      readOnlyHint: tool.effect === "none",
      untrustedContentHint: tool.untrustedOutput,
    },
    execute,
  };
}

const TRIAL_META = "origin-trial";

/** Chrome only offers WebMCP to the sites of its trial, by the token this build was given. */
function joinTrial(): void {
  const token = import.meta.env.VITE_WEBMCP_TRIAL_TOKEN?.trim();
  if (!token || document.head.querySelector(`meta[http-equiv="${TRIAL_META}"]`)) {
    return;
  }
  const meta = document.createElement("meta");
  meta.httpEquiv = TRIAL_META;
  meta.content = token;
  document.head.append(meta);
}

/** Registers the tools until `signal` aborts; they are only loaded in a browser that takes them. */
export function offerPageTools(load: () => Promise<PageTool[]>, signal: AbortSignal): void {
  joinTrial();
  const { toolManager } = window;
  const registry = toolManager ?? document.modelContext;
  if (!registry) {
    return;
  }
  const describe = toolManager ? draftTool : chromeTool;
  const register = async () => {
    const tools = await load();
    if (!signal.aborted) {
      await Promise.all(tools.map((tool) => registry.registerTool(describe(tool), { signal })));
    }
  };
  const ready = register().catch((error: unknown) => {
    // Taking a tool back rejects its registration in the draft.
    if (!signal.aborted) {
      console.warn("WebMCP: could not offer the editor's tools.", error);
    }
  });
  registry.waitForToolsUntil?.(ready);
}
