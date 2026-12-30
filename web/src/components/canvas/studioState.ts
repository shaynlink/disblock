import type { BotCanvas } from "../../canvas/canvas.ts";

/** The field of a text element, where the text tool puts the caret. */
export const TEXT_FIELD_ID = "canvas-element-text";

/** The canvas being edited, what is selected on it, and the steps to undo. */
export interface StudioState {
  canvas: BotCanvas;
  selection: ReadonlySet<string>;
  past: readonly BotCanvas[];
  future: readonly BotCanvas[];
  /** The last change. One with the same key, right after, belongs to the same step. */
  last: { key: string; at: number } | null;
}

export type StudioAction =
  | { type: "load"; canvas: BotCanvas }
  | { type: "select"; ids: Iterable<string> }
  | { type: "undo" | "redo" }
  | {
      type: "edit";
      canvas: BotCanvas;
      /** What is changed: a gesture or a field. Without one, the change is a step of its own. */
      key?: string;
      at: number;
      selection?: Iterable<string>;
    };

const MAX_STEPS = 100;
/** Typing again in a field after this long is another step to undo. */
const STEP_PAUSE = 1_500;

export function startStudio(canvas: BotCanvas): StudioState {
  return { canvas, selection: new Set(), past: [], future: [], last: null };
}

/** Leaves out the elements that are not there any more. */
function kept(canvas: BotCanvas, ids: Iterable<string>): ReadonlySet<string> {
  const wanted = new Set(ids);
  return new Set(canvas.elements.map(({ id }) => id).filter((id) => wanted.has(id)));
}

export function studioReducer(state: StudioState, action: StudioAction): StudioState {
  switch (action.type) {
    case "load":
      return startStudio(action.canvas);
    case "select":
      return { ...state, selection: kept(state.canvas, action.ids), last: null };
    case "undo": {
      const canvas = state.past.at(-1);
      return canvas
        ? {
            canvas,
            selection: kept(canvas, state.selection),
            past: state.past.slice(0, -1),
            future: [state.canvas, ...state.future],
            last: null,
          }
        : state;
    }
    case "redo": {
      const [canvas, ...future] = state.future;
      return canvas
        ? {
            canvas,
            selection: kept(canvas, state.selection),
            past: [...state.past, state.canvas],
            future,
            last: null,
          }
        : state;
    }
    case "edit": {
      if (action.canvas === state.canvas) {
        return state;
      }
      const { key, at } = action;
      const isSameStep =
        key !== undefined && state.last?.key === key && at - state.last.at < STEP_PAUSE;
      return {
        canvas: action.canvas,
        selection: kept(action.canvas, action.selection ?? state.selection),
        past: isSameStep ? state.past : [...state.past, state.canvas].slice(-MAX_STEPS),
        future: [],
        last: key === undefined ? null : { key, at },
      };
    }
  }
}
