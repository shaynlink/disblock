import * as Blockly from "blockly";
import { generateProgram } from "./generate.ts";
import { loadProgram } from "./slotFields.ts";
import { validateWorkspace } from "./validate.ts";

export interface WorkspaceEnvelope {
  format: "disblock-workspace";
  version: 1;
  botName?: string;
  exportedAt: string;
  workspace: {
    blocks?: {
      blocks?: Blockly.serialization.blocks.State[];
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
}

export interface ValidatedImport {
  workspace: WorkspaceEnvelope["workspace"];
  handlerCount: number;
  subflowCount: number;
  topBlockCount: number;
  warningCount: number;
  error: string | null;
}

function extractWorkspaceObject(parsed: unknown): WorkspaceEnvelope["workspace"] | null {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const candidate =
    record.workspace && typeof record.workspace === "object" && !Array.isArray(record.workspace)
      ? (record.workspace as Record<string, unknown>)
      : record;
  const blocks = candidate.blocks;
  if (!blocks || typeof blocks !== "object" || Array.isArray(blocks)) {
    return null;
  }
  const blockList = (blocks as Record<string, unknown>).blocks;
  if (blockList !== undefined && !Array.isArray(blockList)) {
    return null;
  }
  return candidate as WorkspaceEnvelope["workspace"];
}

/**
 * Parses and validates an imported `.disblock.json` or raw Blockly workspace JSON string
 * inside a headless Blockly workspace so invalid payloads cannot corrupt the live editor.
 */
export function validateImportedWorkspaceJson(raw: string): ValidatedImport | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { error: err instanceof Error ? `Invalid JSON: ${err.message}` : "Invalid JSON." };
  }

  const candidate = extractWorkspaceObject(parsed);
  if (!candidate) {
    return {
      error: "JSON does not contain a valid Disblock workspace (`blocks` object missing).",
    };
  }

  const headless = new Blockly.Workspace();
  try {
    loadProgram(candidate, headless);
    const issues = validateWorkspace(headless);
    const errors = issues.filter((issue) => issue.severity === "error");
    const warnings = issues.filter((issue) => issue.severity !== "error");
    const program = generateProgram(headless);
    return {
      workspace: candidate,
      handlerCount: program.handlers.length,
      subflowCount: program.subflows?.length ?? 0,
      topBlockCount: headless.getTopBlocks(false).length,
      warningCount: warnings.length,
      error: errors[0]?.message ?? null,
    };
  } catch (err) {
    return {
      error:
        err instanceof Error
          ? err.message
          : "Imported workspace contains unsupported or incomplete blocks.",
    };
  } finally {
    headless.dispose();
  }
}
