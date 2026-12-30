/** Reads canvases saved with a program. Imported files can hold anything. */
import {
  ALIGNS,
  type BotCanvas,
  CANVAS_ARG_KINDS,
  CANVAS_FONTS,
  type CanvasArg,
  type CanvasElement,
  MAX_CANVAS_ARGS,
  MAX_CANVAS_ELEMENTS,
  MAX_CANVAS_PATH_POINTS,
  MAX_CANVASES,
  type Measure,
  newId,
  type Paint,
  PATH_SCALE,
  type ProgramCanvas,
  type Shadow,
  type Shape,
  type Stroke,
} from "./canvas.ts";

type Raw = Readonly<Record<string, unknown>>;

function record(value: unknown): Raw | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : null;
}

function list(value: unknown, limit: number): Raw[] {
  return Array.isArray(value)
    ? value
        .map(record)
        .filter((item) => item !== null)
        .slice(0, limit)
    : [];
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function integer(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
}

function measure(value: unknown, fallback: number): Measure {
  return typeof value === "string" ? value : integer(value, fallback);
}

function oneOf<const T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

function readPaint(value: unknown): Paint | null {
  const raw = record(value);
  switch (raw?.type) {
    case "solid":
      return { type: "solid", color: text(raw.color) };
    case "linear":
      return {
        type: "linear",
        from: text(raw.from),
        to: text(raw.to),
        angle: measure(raw.angle, 0),
      };
    case "radial":
      return { type: "radial", from: text(raw.from), to: text(raw.to) };
    default:
      return null;
  }
}

function readStroke(value: unknown): Stroke | null {
  const raw = record(value);
  return raw && { color: text(raw.color), width: measure(raw.width, 0) };
}

function readShadow(value: unknown): Shadow | null {
  const raw = record(value);
  return (
    raw && {
      color: text(raw.color),
      x: measure(raw.x, 0),
      y: measure(raw.y, 0),
      blur: measure(raw.blur, 0),
    }
  );
}

function readPoints(value: unknown): [number, number][] {
  const inside = (at: unknown) => Math.min(Math.max(integer(at, 0), 0), PATH_SCALE);
  return Array.isArray(value)
    ? value
        .filter((point) => Array.isArray(point))
        .slice(0, MAX_CANVAS_PATH_POINTS)
        .map(([x, y]): [number, number] => [inside(x), inside(y)])
    : [];
}

function readShape(value: unknown): Shape | null {
  const raw = record(value);
  switch (raw?.type) {
    case "text":
      return {
        type: "text",
        text: text(raw.text),
        font: oneOf(CANVAS_FONTS, raw.font, "inter"),
        bold: raw.bold === true,
        size: measure(raw.size, 32),
        align: oneOf(ALIGNS, raw.align, "start"),
        vertical_align: oneOf(ALIGNS, raw.vertical_align, "start"),
      };
    case "image":
      return {
        type: "image",
        url: text(raw.url),
        fit: oneOf(["cover", "contain"], raw.fit, "cover"),
        mask: oneOf(["rectangle", "ellipse"], raw.mask, "rectangle"),
        radius: measure(raw.radius, 0),
      };
    case "rectangle":
      return { type: "rectangle", radius: measure(raw.radius, 0) };
    case "ellipse":
      return { type: "ellipse" };
    case "arc":
      return {
        type: "arc",
        start: measure(raw.start, 0),
        sweep: measure(raw.sweep, 360),
        thickness: measure(raw.thickness, 10),
        rounded: raw.rounded === true,
      };
    case "path": {
      const points = readPoints(raw.points);
      return points.length < 2
        ? null
        : { type: "path", points, closed: raw.closed === true, smooth: raw.smooth === true };
    }
    default:
      return null;
  }
}

/** An element, or null when nothing can be drawn of it. Copied elements are read too. */
export function readElement(raw: Raw): CanvasElement | null {
  const shape = readShape(raw.shape);
  return (
    shape && {
      id: text(raw.id) || newId(),
      name: text(raw.name),
      locked: raw.locked === true,
      hidden: raw.hidden === true,
      x: measure(raw.x, 0),
      y: measure(raw.y, 0),
      width: measure(raw.width, 100),
      height: measure(raw.height, 100),
      rotation: measure(raw.rotation, 0),
      opacity: measure(raw.opacity, 100),
      visible_if: typeof raw.visible_if === "string" ? raw.visible_if : null,
      fill: readPaint(raw.fill),
      stroke: readStroke(raw.stroke),
      shadow: readShadow(raw.shadow),
      shape,
    }
  );
}

function readArg(raw: Raw): CanvasArg {
  return {
    id: text(raw.id) || newId(),
    name: text(raw.name),
    kind: oneOf(CANVAS_ARG_KINDS, raw.kind, "text"),
    default: text(raw.default),
    sample: text(raw.sample),
  };
}

/** Keeps the first item of each ID: blocks and layers find theirs by it. */
function unique<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.toReversed().map((item) => [item.id, item])).values()].toReversed();
}

function readCanvas(raw: Raw): BotCanvas {
  return {
    id: text(raw.id) || newId(),
    name: text(raw.name),
    width: integer(raw.width, 800),
    height: integer(raw.height, 300),
    background: readPaint(raw.background),
    args: unique(list(raw.args, MAX_CANVAS_ARGS).map(readArg)),
    elements: unique(
      list(raw.elements, MAX_CANVAS_ELEMENTS)
        .map(readElement)
        .filter((element) => element !== null),
    ),
  };
}

/**
 * A canvas of a published program, which has none of the editor's own details. It takes them from
 * the canvas the editor had before it, where they still stand for the same argument or element.
 */
export function canvasOfProgram(published: ProgramCanvas, before?: BotCanvas): BotCanvas {
  const canvas = readCanvas({ ...published });
  const looks = before ? before.elements.filter(({ hidden }) => !hidden) : [];
  return {
    ...canvas,
    args: canvas.args.map((arg) => {
      const known = before?.args.find(({ name }) => name === arg.name);
      return known ? { ...arg, id: known.id, sample: known.sample } : arg;
    }),
    elements: canvas.elements.map((element) => {
      const same = looks.findIndex((known) => sameLook(known, element));
      if (same === -1) {
        return element;
      }
      const [{ id, name, locked }] = looks.splice(same, 1);
      return { ...element, id, name, locked };
    }),
  };
}

function sameLook(left: CanvasElement, right: CanvasElement): boolean {
  const look = ({
    id: _id,
    name: _name,
    locked: _locked,
    hidden: _hidden,
    ...rest
  }: CanvasElement) => JSON.stringify(rest);
  return look(left) === look(right);
}

export function readCanvases(state: unknown): BotCanvas[] {
  return unique(list(state, MAX_CANVASES).map(readCanvas));
}
