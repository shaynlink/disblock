/**
 * A canvas with its formulas worked out, and what would keep the bot from drawing it. The bot
 * does both in `crates/program/src/canvas/mod.rs`.
 */
import {
  type BotCanvas,
  bounded,
  type CanvasArg,
  type CanvasElement,
  isArgName,
  isColor,
  mapElement,
  mapPaint,
  type Mapper,
  MAX_CANVAS_ARG_LENGTH,
  MAX_CANVAS_ARGS,
  MAX_CANVAS_ELEMENTS,
  MAX_CANVAS_IMAGES,
  MAX_CANVAS_NAME_LENGTH,
  MAX_CANVAS_PATH_POINTS,
  MAX_CANVAS_SHADOWS,
  MAX_CANVAS_SIDE,
  MAX_CANVAS_TEXT_LENGTH,
  MIN_CANVAS_SIDE,
  type Paint,
  type ProgramCanvas,
} from "./canvas.ts";
import {
  evaluateOr0,
  type FormulaProblem,
  formulaProblem,
  type FormulaValue,
  isTrue,
  renderTemplate,
  templatePieces,
  valueNumber,
} from "./formula.ts";
import { mediaId } from "../lib/media.ts";

/** Shown in place of a colour that is none. */
const FALLBACK_COLOR = "#4E5058";

/** Whether the bot can load an image: on the web, or in its owner's Cloud. */
export function isCanvasImage(address: string): boolean {
  return address.startsWith("https://") || mediaId(address) !== null;
}

/** A canvas ready to be drawn: numbers, colours and texts, without the hidden elements. */
export interface DrawnCanvas extends Pick<BotCanvas, "id" | "width" | "height"> {
  background: Paint<number> | null;
  elements: CanvasElement<number>[];
}

export type ArgValues = ReadonlyMap<string, FormulaValue>;

/** The arguments as formulas read them. */
export function argValues(
  args: readonly Pick<CanvasArg, "name" | "kind">[],
  text: (name: string) => string,
): ArgValues {
  return new Map(
    args.map(({ name, kind }) => [name, kind === "number" ? valueNumber(text(name)) : text(name)]),
  );
}

/** The values the editor draws a canvas with. */
export function sampleValues(canvas: Pick<BotCanvas, "args">): ArgValues {
  const samples = new Map(canvas.args.map((arg) => [arg.name, arg.sample]));
  return argValues(canvas.args, (name) => samples.get(name) ?? "");
}

function resolver(values: ArgValues): Mapper<number> {
  const render = (template: string, limit: number) => {
    const text = renderTemplate(template, values);
    return text.length > limit ? Array.from(text).slice(0, limit).join("") : text;
  };
  return {
    measure: (measure, bound) =>
      bounded(
        typeof measure === "number" ? measure : valueNumber(evaluateOr0(measure, values)),
        bound,
      ),
    color: (template) => {
      const color = render(template, MAX_CANVAS_ARG_LENGTH);
      return isColor(color) ? color : FALLBACK_COLOR;
    },
    url: (template) => render(template, MAX_CANVAS_ARG_LENGTH),
    text: (template) => render(template, MAX_CANVAS_TEXT_LENGTH),
  };
}

export function resolveElement(element: CanvasElement, values: ArgValues): CanvasElement<number> {
  return mapElement(element, resolver(values));
}

export function isShown(element: CanvasElement, values: ArgValues): boolean {
  return (
    !element.hidden &&
    (element.visible_if === null || isTrue(evaluateOr0(element.visible_if, values)))
  );
}

export function resolveCanvas(canvas: BotCanvas, values: ArgValues): DrawnCanvas {
  const to = resolver(values);
  const { id, width, height, background } = canvas;
  return {
    id,
    width,
    height,
    background: background && mapPaint(background, to),
    elements: canvas.elements
      .filter((element) => isShown(element, values))
      .map((element) => mapElement(element, to)),
  };
}

/** A published canvas, drawn with the values a message gives it. */
export function drawCanvas(
  canvas: ProgramCanvas,
  given: Readonly<Record<string, string>>,
): DrawnCanvas {
  return resolveCanvas(
    {
      ...canvas,
      args: [],
      elements: canvas.elements.map((look, index) => ({
        ...look,
        id: String(index),
        name: "",
        locked: false,
        hidden: false,
      })),
    },
    argValues(canvas.args, (name) => given[name] ?? ""),
  );
}

export type ElementProblem =
  | { kind: "formula"; source: string; problem: FormulaProblem }
  | { kind: "color"; value: string }
  | { kind: "image"; value: string }
  | { kind: "textTooLong" }
  | { kind: "path" };

export type CanvasProblem =
  | {
      kind:
        | "name"
        | "size"
        | "tooManyArgs"
        | "tooManyElements"
        | "tooManyImages"
        | "tooManyShadows";
    }
  | { kind: "argName" | "duplicateArg" | "defaultTooLong"; argId: string; name: string }
  | { kind: "element"; elementId: string | null; problem: ElementProblem };

/** Every problem of a formula, a colour… `names` are the arguments it can read. */
function problemFinder(names: ReadonlySet<string>, found: (problem: ElementProblem) => void) {
  const formula = (source: string) => {
    const problem = formulaProblem(source, names);
    if (problem) {
      found({ kind: "formula", source, problem });
    }
  };
  const template = (value: string): boolean => {
    const formulas = templatePieces(value).filter((piece) => piece.kind === "formula");
    formulas.forEach((piece) => formula(piece.value));
    return formulas.length > 0;
  };
  const finder: Mapper<number> = {
    measure: (measure) => {
      if (typeof measure === "string") {
        formula(measure);
      }
      return 0;
    },
    color: (color) => {
      if (!template(color) && !isColor(color)) {
        found({ kind: "color", value: color });
      }
      return color;
    },
    url: (url) => {
      if (!template(url) && url !== "" && !isCanvasImage(url)) {
        found({ kind: "image", value: url });
      }
      return url;
    },
    text: (text) => {
      template(text);
      if (Array.from(text).length > MAX_CANVAS_TEXT_LENGTH) {
        found({ kind: "textTooLong" });
      }
      return text;
    },
  };
  return { formula, finder };
}

export function elementProblems(
  element: CanvasElement,
  names: ReadonlySet<string>,
): ElementProblem[] {
  const problems: ElementProblem[] = [];
  const { formula, finder } = problemFinder(names, (problem) => problems.push(problem));
  if (element.visible_if !== null) {
    formula(element.visible_if);
  }
  const { shape } = element;
  if (
    shape.type === "path" &&
    (shape.points.length < 2 || shape.points.length > MAX_CANVAS_PATH_POINTS)
  ) {
    problems.push({ kind: "path" });
  }
  mapElement(element, finder);
  return problems;
}

/** What keeps the bot from drawing the canvas. */
export function canvasProblems(canvas: BotCanvas): CanvasProblem[] {
  const problems: CanvasProblem[] = [];
  if (!canvas.name.trim() || canvas.name.trim().length > MAX_CANVAS_NAME_LENGTH) {
    problems.push({ kind: "name" });
  }
  const fits = (side: number) =>
    Number.isInteger(side) && side >= MIN_CANVAS_SIDE && side <= MAX_CANVAS_SIDE;
  if (!fits(canvas.width) || !fits(canvas.height)) {
    problems.push({ kind: "size" });
  }
  if (canvas.args.length > MAX_CANVAS_ARGS) {
    problems.push({ kind: "tooManyArgs" });
  }
  const names = new Set<string>();
  for (const { id: argId, name, default: fallback } of canvas.args) {
    if (!isArgName(name)) {
      problems.push({ kind: "argName", argId, name });
    } else if (names.has(name)) {
      problems.push({ kind: "duplicateArg", argId, name });
    }
    if (Array.from(fallback).length > MAX_CANVAS_ARG_LENGTH) {
      problems.push({ kind: "defaultTooLong", argId, name });
    }
    names.add(name);
  }

  const elements = canvas.elements.filter((element) => !element.hidden);
  if (elements.length > MAX_CANVAS_ELEMENTS) {
    problems.push({ kind: "tooManyElements" });
  }
  if (elements.filter((element) => element.shape.type === "image").length > MAX_CANVAS_IMAGES) {
    problems.push({ kind: "tooManyImages" });
  }
  if (elements.filter((element) => element.shadow).length > MAX_CANVAS_SHADOWS) {
    problems.push({ kind: "tooManyShadows" });
  }
  if (canvas.background) {
    const { finder } = problemFinder(names, (problem) =>
      problems.push({ kind: "element", elementId: null, problem }),
    );
    mapPaint(canvas.background, finder);
  }
  for (const element of elements) {
    for (const problem of elementProblems(element, names)) {
      problems.push({ kind: "element", elementId: element.id, problem });
    }
  }
  return problems;
}
