import type { Say } from "../lib/say.ts";
import { useI18n } from "../lib/useI18n.ts";
import { useSay } from "../lib/useSay.ts";
import { Dialog } from "./ui.tsx";

interface ShortcutItem {
  keys: string[];
  label: string;
}

/** The shortcuts by group; `searchLabel` names Cmd+K in the interface's language. */
function shortcutGroups(
  searchLabel: string,
  say: Say,
): ReadonlyArray<{ title: string; items: readonly ShortcutItem[] }> {
  const shift = say("Shift", "Maj");
  return [
    {
      title: say("Navigation & palette", "Navigation et palette"),
      items: [
        { keys: ["⌘/Ctrl", "K"], label: searchLabel },
        {
          keys: ["⌘/Ctrl", "J"],
          label: say("Jump to an existing block in workspace", "Aller à un bloc déjà placé"),
        },
        {
          keys: ["⌘/Ctrl", shift, "O"],
          label: say(
            "Open workspace outline (handlers, vars & orphans)",
            "Ouvrir le plan du bot (déclencheurs, variables et cibles non reliées)",
          ),
        },
        { keys: ["?"], label: say("Show keyboard shortcuts", "Afficher les raccourcis clavier") },
      ],
    },
    {
      title: say("Editing blocks", "Modifier les blocs"),
      items: [
        {
          keys: ["⌘/Ctrl", "D"],
          label: say("Duplicate selected block", "Dupliquer le bloc sélectionné"),
        },
        {
          keys: ["⌘/Ctrl", "E"],
          label: say(
            "Enable or disable selected block",
            "Activer ou désactiver le bloc sélectionné",
          ),
        },
        {
          keys: ["⌘/Ctrl", "C / V / X"],
          label: say(
            "Copy, paste, or cut selected block",
            "Copier, coller ou couper le bloc sélectionné",
          ),
        },
        {
          keys: [say("Delete / Backspace", "Suppr / Retour arrière")],
          label: say("Delete selected block", "Supprimer le bloc sélectionné"),
        },
      ],
    },
    {
      title: say("History & saving", "Historique et enregistrement"),
      items: [
        { keys: ["⌘/Ctrl", "Z"], label: say("Undo", "Annuler") },
        { keys: ["⌘/Ctrl", shift, "Z"], label: say("Redo", "Rétablir") },
        {
          keys: ["⌘/Ctrl", "S"],
          label: say("Save bot & deploy changes", "Enregistrer et déployer le bot"),
        },
      ],
    },
  ];
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const say = useSay();
  const searchLabel = useI18n().copy.editor.search.shortcut;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title={say("Editor shortcuts", "Raccourcis de l'éditeur")}
      description={say(
        "Speed up editing when building and navigating bot flows.",
        "Allez plus vite pour construire le bot et vous y déplacer.",
      )}
    >
      <div className="space-y-4">
        {shortcutGroups(searchLabel, say).map((group) => (
          <section key={group.title} className="space-y-2">
            <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {group.title}
            </h2>
            <ul className="divide-y rounded-lg border">
              {group.items.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span>{item.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((key) => (
                      <kbd
                        key={key}
                        className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
                      >
                        {key}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
