/** What a command option of each kind can be limited with: only that is shown on its block. */
import * as Blockly from "blockly";
import type { CommandOption } from "../types.ts";
import { OPTION_KIND_EXTENSION } from "./definitions/shared.ts";

type OptionKind = CommandOption["kind"];

const NUMBERS: readonly OptionKind[] = ["integer", "number"];
const TYPED: readonly OptionKind[] = ["string", ...NUMBERS];

const LIMITS = {
  AUTOCOMPLETE: TYPED,
  CHOICES: TYPED,
  MIN_VALUE: NUMBERS,
  MAX_VALUE: NUMBERS,
  MIN_LENGTH: ["string"],
  MAX_LENGTH: ["string"],
  CHANNEL_TYPES: ["channel"],
  FILE_TYPES: ["attachment"],
} as const satisfies Record<string, readonly OptionKind[]>;

export type OptionLimit = keyof typeof LIMITS;

/** Whether Discord takes that limit on an option of that kind. */
export function optionTakes(kind: string, limit: OptionLimit): boolean {
  return (LIMITS[limit] as readonly string[]).includes(kind);
}

/**
 * Shows the limits of the option's kind. The others keep what they hold, for the kind to be
 * changed back, but are not sent. Choices already there stay in sight: they cannot be ignored.
 */
export function showOptionLimits(block: Blockly.Block, kind: string): void {
  // A folded block has hidden everything itself.
  if (block.isCollapsed()) {
    return;
  }
  let changed = false;
  for (const input of block.inputList) {
    const limit = [input.name, ...input.fieldRow.map((field) => field.name)].find(
      (name): name is OptionLimit => name !== undefined && name in LIMITS,
    );
    if (!limit) {
      continue;
    }
    const visible = optionTakes(kind, limit) || Boolean(input.connection?.targetBlock());
    if (input.isVisible() !== visible) {
      input.setVisible(visible);
      changed = true;
    }
  }
  if (changed && block instanceof Blockly.BlockSvg && block.rendered) {
    void block.queueRender();
  }
}

/** Every option of a workspace, after it was loaded without sending events. */
export function showAllOptionLimits(workspace: Blockly.Workspace): void {
  for (const block of workspace.getBlocksByType("command_option")) {
    showOptionLimits(block, String(block.getFieldValue("KIND")));
  }
}

export function registerOptionKinds(): void {
  if (Blockly.Extensions.isRegistered(OPTION_KIND_EXTENSION)) {
    return;
  }
  Blockly.Extensions.register(OPTION_KIND_EXTENSION, function (this: Blockly.Block) {
    const sync = () => showOptionLimits(this, String(this.getFieldValue("KIND")));
    this.getField("KIND")?.setValidator((kind: string) => {
      showOptionLimits(this, kind);
      return undefined;
    });
    this.setOnChange((event) => {
      if (!event.isUiEvent) {
        sync();
      }
    });
    sync();
  });
}
