import { useI18n } from "../lib/useI18n.ts";
import { Dialog } from "./ui.tsx";

interface ShortcutItem {
  keys: string[];
  label: string;
}

/** The shortcuts by group; `searchLabel` names Cmd+K in the interface's language. */
function shortcutGroups(
  searchLabel: string,
): ReadonlyArray<{ title: string; items: readonly ShortcutItem[] }> {
  return [
    {
      title: "Navigation & palette",
      items: [
        { keys: ["⌘/Ctrl", "K"], label: searchLabel },
        { keys: ["⌘/Ctrl", "J"], label: "Jump to an existing block in workspace" },
        {
          keys: ["⌘/Ctrl", "Shift", "O"],
          label: "Open workspace outline (handlers, vars & orphans)",
        },
        { keys: ["?"], label: "Show keyboard shortcuts" },
      ],
    },
    {
      title: "Editing blocks",
      items: [
        { keys: ["⌘/Ctrl", "D"], label: "Duplicate selected block" },
        { keys: ["⌘/Ctrl", "E"], label: "Enable or disable selected block" },
        { keys: ["⌘/Ctrl", "C / V / X"], label: "Copy, paste, or cut selected block" },
        { keys: ["Delete / Backspace"], label: "Delete selected block" },
      ],
    },
    {
      title: "History & saving",
      items: [
        { keys: ["⌘/Ctrl", "Z"], label: "Undo" },
        { keys: ["⌘/Ctrl", "Shift", "Z"], label: "Redo" },
        { keys: ["⌘/Ctrl", "S"], label: "Save bot & deploy changes" },
      ],
    },
  ];
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const searchLabel = useI18n().copy.editor.search.shortcut;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title="Editor shortcuts"
      description="Speed up editing when building and navigating bot flows."
    >
      <div className="space-y-4">
        {shortcutGroups(searchLabel).map((group) => (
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
