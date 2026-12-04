import type * as Blockly from "blockly";
import { LibraryBig, Plus } from "lucide-react";
import { HELPER_LIBRARY } from "../blocks/helperLibrary.ts";
import { Button, Dialog } from "./ui.tsx";

/** Pick a portable helper and copy its ordinary subflow definition into this bot. */
export function HelperLibraryDialog({
  open,
  onClose,
  onInsert,
}: {
  open: boolean;
  onClose: () => void;
  onInsert: (state: Blockly.serialization.blocks.State) => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title="Helper library"
      description="Import a reusable helper into this bot. It becomes a normal editable subflow; no shared code is run remotely."
    >
      <div className="grid gap-2">
        {HELPER_LIBRARY.map((helper) => (
          <article key={helper.id} className="rounded-lg border border-line bg-surface-1 p-3">
            <div className="flex items-start gap-3">
              <LibraryBig className="mt-0.5 size-4 shrink-0 text-spark-ink" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-ink">{helper.title}</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                  {helper.description}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onInsert(helper.state);
                  onClose();
                }}
              >
                <Plus /> Import
              </Button>
            </div>
          </article>
        ))}
      </div>
    </Dialog>
  );
}
