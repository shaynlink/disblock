import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { offerPageTools, type PageTool } from "./pageTools.ts";

const TOOL: PageTool = {
  name: "read_it",
  title: "Read it",
  description: "Reads it.",
  inputSchema: { type: "object" },
  outputSchema: { type: "object" },
  effect: "none",
  untrustedOutput: true,
  execute: async (input) => input,
};

/** A browser whose window and document have what is given. */
function browser(found: { toolManager?: object; modelContext?: object }) {
  vi.stubGlobal("window", { toolManager: found.toolManager });
  vi.stubGlobal("document", { modelContext: found.modelContext });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("offering tools to the browser", () => {
  it("does not even load them without WebMCP", () => {
    browser({});
    const load = vi.fn(async () => [TOOL]);
    offerPageTools(load, new AbortController().signal);
    expect(load).not.toHaveBeenCalled();
  });

  it("registers them in Chrome's trial", async () => {
    const registerTool = vi.fn(async (_tool: object, _options: { signal: AbortSignal }) => {});
    browser({ modelContext: { registerTool } });
    const { signal } = new AbortController();
    offerPageTools(async () => [TOOL], signal);
    await vi.waitFor(() => expect(registerTool).toHaveBeenCalledOnce());
    const [tool, options] = registerTool.mock.calls[0];
    expect(tool).toMatchObject({
      name: "read_it",
      description: "Reads it.",
      annotations: { readOnlyHint: true, untrustedContentHint: true },
    });
    expect(options.signal).toBe(signal);
  });

  it("tells the assistant why a tool failed, which Chrome would not", async () => {
    const registerTool = vi.fn(async (_tool: object) => {});
    browser({ modelContext: { registerTool } });
    const failing = {
      ...TOOL,
      execute: async () => {
        throw new Error("There is no handler 3.");
      },
    };
    offerPageTools(async () => [failing], new AbortController().signal);
    await vi.waitFor(() => expect(registerTool).toHaveBeenCalledOnce());
    const { execute } = registerTool.mock.calls[0][0] as PageTool;
    await expect(execute({}, undefined)).resolves.toEqual({ error: "There is no handler 3." });
  });

  it("prefers the current draft, and has assistants wait", async () => {
    const registerTool = vi.fn(async (_tool: object) => {});
    const waitForToolsUntil = vi.fn();
    const older = vi.fn();
    browser({
      toolManager: { registerTool, waitForToolsUntil },
      modelContext: { registerTool: older },
    });
    offerPageTools(async () => [TOOL], new AbortController().signal);
    expect(waitForToolsUntil).toHaveBeenCalledOnce();
    await waitForToolsUntil.mock.calls[0][0];
    expect(registerTool.mock.calls[0][0]).toMatchObject({
      name: "read_it",
      naturalLanguageProperties: {
        title: "Read it",
        annotations: { effectHint: "none", outputTrustHint: "untrusted" },
      },
    });
    expect(older).not.toHaveBeenCalled();
  });

  it("registers nothing once the editor is closed", async () => {
    const registerTool = vi.fn(async () => {});
    browser({ modelContext: { registerTool } });
    const controller = new AbortController();
    let loaded: (tools: PageTool[]) => void = () => {};
    offerPageTools(
      () =>
        new Promise((resolve) => {
          loaded = resolve;
        }),
      controller.signal,
    );
    controller.abort();
    loaded([TOOL]);
    await Promise.resolve();
    expect(registerTool).not.toHaveBeenCalled();
  });
});
