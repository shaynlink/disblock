/**
 * The block that sends a canvas: a list to choose it from, a button to edit it, and a slot for
 * each argument it takes. The slots follow the canvas when its arguments change.
 */
import * as Blockly from "blockly";
import { type BotCanvas, canvasFilename, uniqueName } from "../canvas/canvas.ts";
import type { Locale } from "../i18n/locales.ts";
import { botCanvases, type CanvasBlock } from "./botCanvases.ts";
import {
  CANVAS_ARGS_MUTATOR,
  CANVAS_BLOCK,
  type CanvasSlot,
  canvasSlotInput,
  canvasSlotsOf,
} from "./collectionSlots.ts";
import { text } from "./slotDefaults.ts";
import { sayIn } from "../lib/say.ts";

const NEW_CANVAS = "new canvas";
/** Not a value any canvas has: their IDs are never empty. */
const NO_CANVAS = "";

/** The words of the image field, in a language. */
function canvasWords(locale: Locale): {
  create: string;
  none: string;
  deleted: string;
  edit: string;
} {
  const say = sayIn(locale);
  return {
    create: say("New image…", "Nouvelle image…"),
    none: say("choose…", "choisir…"),
    deleted: say("deleted image", "image supprimée"),
    edit: say("Edit the image", "Modifier l'image"),
  };
}

export interface StudioRequest {
  /** The canvas to open, or null to make a new one. */
  canvasId: string | null;
  /** The block that will send a new canvas. */
  blockId: string | null;
}

type Host = (request: StudioRequest) => void;

let host: Host | null = null;

/** Sets who opens the canvas editor, until the returned function is called. */
export function hostCanvasStudio(next: Host): () => void {
  host = next;
  return () => {
    if (host === next) {
      host = null;
    }
  };
}

/** The workspace that holds the canvases: the palette's blocks show those of the program. */
function programWorkspace(workspace: Blockly.Workspace): Blockly.Workspace {
  return (workspace instanceof Blockly.WorkspaceSvg && workspace.targetWorkspace) || workspace;
}

interface FieldCanvasConfig extends Blockly.FieldConfig {
  locale?: Locale;
}

export class FieldCanvas extends Blockly.FieldDropdown {
  private readonly locale: Locale;

  constructor(config: FieldCanvasConfig) {
    super(Blockly.Field.SKIP_SETUP);
    this.locale = config.locale ?? "en";
    this.menuGenerator_ = () => this.options();
    this.configure_(config);
    this.setValue(NO_CANVAS);
  }

  static override fromJson(options: Blockly.FieldConfig): FieldCanvas {
    return new FieldCanvas(options);
  }

  private options(): Blockly.MenuOption[] {
    const words = canvasWords(this.locale);
    const workspace = this.getSourceBlock()?.workspace;
    const canvases = workspace ? botCanvases(programWorkspace(workspace)) : [];
    const options: Blockly.MenuOption[] = canvases.map(({ id, name }) => [name || "…", id]);
    const value = this.getValue() ?? NO_CANVAS;
    if (!canvases.some((canvas) => canvas.id === value)) {
      options.unshift([value === NO_CANVAS ? words.none : words.deleted, value]);
    }
    options.push([words.create, NEW_CANVAS]);
    return options;
  }

  /** Canvases come and go: the list is read again each time. */
  override getOptions(): Blockly.MenuOption[] {
    return super.getOptions(false);
  }

  /** A canvas that is not there yet, or no more, stays chosen: validation says so. */
  protected override doClassValidation_(value?: string): string {
    return value ?? NO_CANVAS;
  }

  protected override onItemSelected_(menu: Blockly.Menu, item: Blockly.MenuItem): void {
    if (item.getValue() === NEW_CANVAS) {
      host?.({ canvasId: null, blockId: this.getSourceBlock()?.id ?? null });
      return;
    }
    super.onItemSelected_(menu, item);
  }
}

interface CanvasState {
  args: CanvasSlot[];
  /** What was typed in the slots, for undo to bring it back. Never saved. */
  typed?: Record<string, Blockly.serialization.blocks.State>;
}

interface ArgsBlock extends CanvasBlock {
  args_: CanvasSlot[];
  reshape_(args: readonly CanvasSlot[], typed?: CanvasState["typed"]): void;
  changeArgs_(args: readonly CanvasSlot[]): void;
}

const EDIT_ICON = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="9" fill="#fff" fill-opacity=".25"/><path d="m6.5 13.5.6-2.5 5.2-5.2 1.9 1.9L9 12.9z" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>',
)}`;

function labelOf(arg: CanvasSlot): string {
  return `LABEL_${arg.id}`;
}

function typedIn(block: ArgsBlock): NonNullable<CanvasState["typed"]> {
  return Object.fromEntries(
    block.args_.flatMap((arg) => {
      const shadow = block.getInput(canvasSlotInput(arg))?.connection?.getShadowState(true);
      return shadow ? [[arg.id, shadow]] : [];
    }),
  );
}

const mixin = {
  args_: [] as CanvasSlot[],

  saveExtraState(this: ArgsBlock): CanvasState {
    return { args: this.args_ };
  },

  loadExtraState(this: ArgsBlock, state: unknown): void {
    this.reshape_(canvasSlotsOf(state), (state as CanvasState | null)?.typed);
  },

  /** Gives the block these slots, in this order. Those it keeps keep their value. */
  reshape_(
    this: ArgsBlock,
    args: readonly CanvasSlot[],
    typed: NonNullable<CanvasState["typed"]> = {},
  ): void {
    for (const arg of this.args_) {
      if (!args.some((kept) => kept.id === arg.id)) {
        this.removeInput(canvasSlotInput(arg));
      }
    }
    for (const arg of args) {
      const name = canvasSlotInput(arg);
      if (this.getInput(name)) {
        this.setFieldValue(arg.name, labelOf(arg));
        this.moveInputBefore(name, null);
      } else {
        this.appendValueInput(name)
          .setAlign(Blockly.inputs.Align.RIGHT)
          .appendField(new Blockly.FieldLabel(arg.name), labelOf(arg))
          .connection?.setShadowState(typed[arg.id] ?? text("").shadow ?? null);
      }
    }
    this.args_ = args.map(({ id, name }) => ({ id, name }));
  },

  /** Changes the slots as one step to undo. An argument of the same name keeps its value. */
  changeArgs_(this: ArgsBlock, args: readonly CanvasSlot[]): void {
    const before: CanvasState = { args: this.args_, typed: typedIn(this) };
    const after = args.map(({ id, name }) => ({ id, name }));
    if (JSON.stringify(before.args) === JSON.stringify(after)) {
      return;
    }
    const moved: [CanvasSlot, Blockly.Block][] = [];
    const typed: NonNullable<CanvasState["typed"]> = {};
    for (const arg of after) {
      const same = before.args.find(({ name }) => name === arg.name);
      if (!same || before.args.some(({ id }) => id === arg.id)) {
        continue;
      }
      const block = this.getInputTargetBlock(canvasSlotInput(same));
      if (block && !block.isShadow()) {
        block.unplug();
        moved.push([arg, block]);
      }
      const shadow = before.typed?.[same.id];
      if (shadow) {
        typed[arg.id] = shadow;
      }
    }
    this.reshape_(after, typed);
    Blockly.Events.fire(
      new (Blockly.Events.get(Blockly.Events.BLOCK_CHANGE))(
        this,
        "mutation",
        null,
        JSON.stringify(before),
        JSON.stringify({ args: after, typed: typedIn(this) }),
      ),
    );
    for (const [arg, block] of moved) {
      if (block.outputConnection) {
        this.getInput(canvasSlotInput(arg))?.connection?.connect(block.outputConnection);
      }
    }
  },

  followCanvas_(this: ArgsBlock): void {
    const chosen = this.getFieldValue("CANVAS") as string;
    const canvas = botCanvases(programWorkspace(this.workspace)).find(({ id }) => id === chosen);
    if (canvas) {
      this.changeArgs_(canvas.args);
    }
  },
};

/** Runs on each new block: it starts with the first canvas. */
function setUp(this: Blockly.Block): void {
  const block = this as ArgsBlock;
  const edit = new Blockly.FieldImage(EDIT_ICON, 20, 20, "✎", () => {
    if (!block.isInFlyout) {
      const canvasId = block.getFieldValue("CANVAS") as string;
      const known = botCanvases(block.workspace).some(({ id }) => id === canvasId);
      host?.({ canvasId: known ? canvasId : null, blockId: block.id });
    }
  });
  block.inputList[0]?.insertFieldAt(2, edit);
  const first = botCanvases(programWorkspace(block.workspace)).at(0);
  if (first) {
    block.setFieldValue(first.id, "CANVAS");
    block.reshape_(first.args);
  }
  block.setOnChange((event) => {
    if (
      event instanceof Blockly.Events.BlockChange &&
      event.recordUndo &&
      event.blockId === block.id &&
      event.name === "CANVAS"
    ) {
      const group = Blockly.Events.getGroup();
      Blockly.Events.setGroup(event.group);
      try {
        block.followCanvas_();
      } finally {
        Blockly.Events.setGroup(group);
      }
    }
  });
}

export function registerCanvasBlock(): void {
  if (Blockly.Extensions.isRegistered(CANVAS_ARGS_MUTATOR)) {
    return;
  }
  Blockly.fieldRegistry.register("field_canvas", FieldCanvas);
  Blockly.Extensions.registerMutator(CANVAS_ARGS_MUTATOR, { ...mixin }, setUp);
}

/** A command that sends the canvas, as blocks to insert. */
export function canvasCommand(
  workspace: Blockly.Workspace,
  canvas: BotCanvas,
  description: string,
): Blockly.serialization.blocks.State {
  const [slug] = canvasFilename(canvas).split(".");
  const taken = workspace
    .getBlocksByType("slash_command")
    .map((block) => String(block.getFieldValue("NAME")));
  return {
    type: "slash_command",
    fields: { NAME: uniqueName(slug.slice(0, 28), taken, "-"), DESCRIPTION: description },
    inputs: {
      ACTIONS: {
        block: {
          type: "reply_rich",
          fields: { CONTENT: "" },
          inputs: {
            ATTACHMENTS: {
              block: {
                type: CANVAS_BLOCK,
                fields: { CANVAS: canvas.id },
                extraState: { args: canvas.args.map(({ id, name }) => ({ id, name })) },
              },
            },
          },
        },
      },
    },
  };
}
