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
 * Shows or hides the lines of a block. `isShown` gets the names of a line, its input's then its
 * fields', and leaves alone those it returns nothing for.
 */
export function showInputs(
  block: Blockly.Block,
  isShown: (name: string, input: Blockly.Input) => boolean | undefined,
): void {
  // A folded block has hidden everything itself.
  if (block.isCollapsed()) {
    return;
  }
  let changed = false;
  for (const input of block.inputList) {
    const visible = [input.name, ...input.fieldRow.map((field) => field.name)]
      .map((name) => (name === undefined ? undefined : isShown(name, input)))
      .find((shown) => shown !== undefined);
    if (visible !== undefined && input.isVisible() !== visible) {
      input.setVisible(visible);
      changed = true;
    }
  }
  if (changed && block instanceof Blockly.BlockSvg && block.rendered) {
    void block.queueRender();
  }
}

/**
 * Shows the limits of the option's kind. The others keep what they hold, for the kind to be
 * changed back, but are not sent. Choices already there stay in sight: they cannot be ignored.
 */
function showOptionLimits(block: Blockly.Block, kind: string): void {
  showInputs(block, (name, input) =>
    name in LIMITS
      ? optionTakes(kind, name as OptionLimit) || Boolean(input.connection?.targetBlock())
      : undefined,
  );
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
