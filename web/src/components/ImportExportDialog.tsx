import { useState, type ChangeEvent } from "react";
import { Check, Copy, Download, FileJson, Upload } from "lucide-react";
import { validateImportedWorkspaceJson, type WorkspaceEnvelope } from "../blocks/workspaceJson.ts";
import { Button, Dialog } from "./ui.tsx";

function slugifyBotName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "disblock-bot";
}

/**
 * Dialog for exporting the workspace as `.disblock.json` or importing validated JSON blocks.
 */
export function ImportExportDialog({
  open,
  botName,
  onClose,
  getWorkspaceState,
  onImportWorkspace,
}: {
  open: boolean;
  botName: string;
  onClose: () => void;
  getWorkspaceState: () => object | null;
  onImportWorkspace: (workspace: object, mode: "replace" | "append") => void;
}) {
  const [rawInput, setRawInput] = useState("");
  const [copiedExport, setCopiedExport] = useState(false);

  const exportPayload = (): string => {
    const workspace = getWorkspaceState() ?? { blocks: { blocks: [] } };
    const envelope: WorkspaceEnvelope = {
      format: "disblock-workspace",
      version: 1,
      botName,
      exportedAt: new Date().toISOString(),
      workspace: workspace as WorkspaceEnvelope["workspace"],
    };
    return JSON.stringify(envelope, null, 2);
  };

  const handleDownload = () => {
    const json = exportPayload();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slugifyBotName(botName)}.disblock.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyExport = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(exportPayload());
      setCopiedExport(true);
      window.setTimeout(() => setCopiedExport(false), 1800);
    } catch {
      // Clipboard API requires secure context / permissions.
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawInput(reader.result);
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  };

  const trimmed = rawInput.trim();
  const validation = trimmed ? validateImportedWorkspaceJson(trimmed) : null;
  const validated = validation && "workspace" in validation ? validation : null;
  const validationError = validation && "error" in validation ? validation.error : null;

  const applyImport = (mode: "replace" | "append") => {
    if (!validated) {
      return;
    }
    onImportWorkspace(validated.workspace, mode);
    setRawInput("");
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Import & Export workspace"
      description="Back up your bot as a portable .disblock.json file or paste/upload blocks to append or replace."
      size="xl"
    >
      <div className="space-y-5">
        <section className="space-y-2 rounded-lg border bg-muted/20 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <FileJson className="size-4 text-primary" aria-hidden="true" />
            Export current workspace
          </h2>
          <p className="text-xs text-muted-foreground">
            Includes all trigger blocks, subflows, and coordinates in portable Blockly JSON.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" onClick={handleDownload}>
              <Download className="size-4" aria-hidden="true" />
              Download .disblock.json
            </Button>
            <Button variant="outline" size="sm" onClick={() => void handleCopyExport()}>
              {copiedExport ? (
                <>
                  <Check className="size-4 text-emerald-600" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-4" aria-hidden="true" />
                  Copy workspace JSON
                </>
              )}
            </Button>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Import JSON workspace</h2>
              <p className="text-xs text-muted-foreground">
                Upload a `.disblock.json` file or paste workspace JSON below.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-background px-3 py-1.5 text-xs font-medium shadow-xs hover:bg-accent">
              <Upload className="size-3.5" aria-hidden="true" />
              Choose file
              <input
                type="file"
                accept=".json,.disblock.json,application/json"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            value={rawInput}
            onChange={(event) => setRawInput(event.target.value)}
            rows={7}
            spellCheck={false}
            placeholder='{"format": "disblock-workspace", "version": 1, "workspace": {"blocks": {"blocks": [...]}}}'
            className="w-full rounded-md border border-input bg-background p-3 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />

          {validationError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {validationError}
            </div>
          )}

          {validated && !validationError && (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
              Valid workspace: {validated.handlerCount} handler
              {validated.handlerCount === 1 ? "" : "s"}, {validated.subflowCount} subflow
              {validated.subflowCount === 1 ? "" : "s"} ({validated.topBlockCount} top-level block
              {validated.topBlockCount === 1 ? "" : "s"}).
              {validated.warningCount > 0
                ? ` (${validated.warningCount} warning${validated.warningCount === 1 ? "" : "s"} to review after import)`
                : ""}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!validated}
              onClick={() => applyImport("append")}
            >
              Append blocks
            </Button>
            <Button size="sm" disabled={!validated} onClick={() => applyImport("replace")}>
              Replace workspace
            </Button>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
