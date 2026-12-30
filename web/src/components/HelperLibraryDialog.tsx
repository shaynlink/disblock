import type * as Blockly from "blockly";
import { LibraryBig, Plus } from "lucide-react";
import { helperLibrary } from "../blocks/helperLibrary.ts";
import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";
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
  const { locale } = useI18n();
  const say = useSay();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title={say("Helper library", "Bibliothèque de sous-flux")}
      description={say(
        "Import a reusable helper into this bot. It becomes a normal editable subflow; no shared code is run remotely.",
        "Importez un sous-flux tout prêt dans ce bot. Il devient un sous-flux normal et modifiable ; aucun code partagé n'est exécuté à distance.",
      )}
    >
      <div className="grid gap-2">
        {helperLibrary(locale).map((helper) => (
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
                <Plus /> {say("Import", "Importer")}
              </Button>
            </div>
          </article>
        ))}
      </div>
    </Dialog>
  );
}
