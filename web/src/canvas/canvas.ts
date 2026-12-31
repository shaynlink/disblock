/**
 * Canvases: images drawn in the editor, and sent by blocks that give them their values.
 *
 * The bot reads the same model (`crates/program/src/canvas/mod.rs`). What only the editor
 * needs, such as the name of a layer or an argument's test value, stays in the workspace:
 * `programCanvas` leaves it out of the published program.
 */

export const MAX_CANVASES = 25;
export const MIN_CANVAS_SIDE = 16;
export const MAX_CANVAS_SIDE = 2_048;
export const MAX_CANVAS_ARGS = 20;
export const MAX_CANVAS_ELEMENTS = 100;
export const MAX_CANVAS_IMAGES = 8;
export const MAX_CANVAS_SHADOWS = 12;
export const MAX_CANVAS_NAME_LENGTH = 64;
export const MAX_CANVAS_ARG_NAME_LENGTH = 32;
export const MAX_CANVAS_ARG_LENGTH = 2_000;
export const MAX_CANVAS_TEXT_LENGTH = 1_000;
export const MAX_CANVAS_PATH_POINTS = 500;
/** Canvases in one message. */
export const MAX_MESSAGE_CANVASES = 4;
/** The largest canvas, in pixels, that a run draws without costing more. */
const INCLUDED_CANVAS_PIXELS = 500_000;
/** The largest canvas, in pixels, that costs a single DCU more. */
const LARGE_CANVAS_PIXELS = 2_000_000;

/** The DCU that drawing a canvas of this size adds to a run, as the runtime counts them. */
export function extraCanvasUnits({ width, height }: { width: number; height: number }): number {
  const pixels = width * height;
  if (pixels <= INCLUDED_CANVAS_PIXELS) {
    return 0;
  }
  return pixels <= LARGE_CANVAS_PIXELS ? 1 : 2;
}
/** Path points are positions in their frame: from 0 to this, on both axes. */
export const PATH_SCALE = 1_000;

/** A number, or the formula that gives it. */
export type Measure = number | string;

export const CANVAS_ARG_KINDS = ["text", "number", "image", "color"] as const;
export type CanvasArgKind = (typeof CANVAS_ARG_KINDS)[number];

/** A value the block that sends the canvas gives it. */
export interface CanvasArg {
  /** Keeps the argument's slot on blocks when it is renamed. */
  id: string;
  name: string;
  kind: CanvasArgKind;
  /** Used when the block gives nothing. Holds placeholders, like a message. */
  default: string;
  /** What the editor draws the canvas with. */
  sample: string;
}

/** Colours are `#RRGGBB`, `#RRGGBBAA` or a template giving one. `N` is how numbers are held. */
export type Paint<N = Measure> =
  | { type: "solid"; color: string }
  /** The angle goes clockwise from left to right, in degrees. */
  | { type: "linear"; from: string; to: string; angle: N }
  | { type: "radial"; from: string; to: string };

export interface Stroke<N = Measure> {
  color: string;
  width: N;
}

export interface Shadow<N = Measure> {
  color: string;
  x: N;
  y: N;
  blur: N;
}

export const CANVAS_FONTS = [
  "inter",
  "bricolage_grotesque",
  "instrument_sans",
  "jetbrains_mono",
] as const;
export type CanvasFont = (typeof CANVAS_FONTS)[number];

/** Left or top, centre, right or bottom. */
export const ALIGNS = ["start", "center", "end"] as const;
export type Align = (typeof ALIGNS)[number];

export type Shape<N = Measure> =
  | {
      type: "text";
      text: string;
      font: CanvasFont;
      bold: boolean;
      /** Shrunk when the text does not fit in its frame. */
      size: N;
      align: Align;
      vertical_align: Align;
    }
  | {
      type: "image";
      url: string;
      fit: "cover" | "contain";
      mask: "rectangle" | "ellipse";
      radius: N;
    }
  | { type: "rectangle"; radius: N }
  | { type: "ellipse" }
  /** Part of a ring. Angles go clockwise from the top, in degrees. */
  | { type: "arc"; start: N; sweep: N; thickness: N; rounded: boolean }
  | { type: "path"; points: [number, number][]; closed: boolean; smooth: boolean };

export type ShapeType = Shape["type"];

/** What the bot knows of an element. */
export interface ElementLook<N = Measure> {
  x: N;
  y: N;
  width: N;
  height: N;
  rotation: N;
  opacity: N;
  /** A formula: the element is drawn when its result is neither 0 nor empty. */
  visible_if: string | null;
  fill: Paint<N> | null;
  stroke: Stroke<N> | null;
  shadow: Shadow<N> | null;
  shape: Shape<N>;
}

export interface CanvasElement<N = Measure> extends ElementLook<N> {
  id: string;
  /** The name the user gave its layer. Empty: it is named after its content. */
  name: string;
  locked: boolean;
  /** Hidden in the editor, and from the published image. */
  hidden: boolean;
}

export interface BotCanvas {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Transparent without one. */
  background: Paint | null;
  args: CanvasArg[];
  /** From the one at the back to the one in front. */
  elements: CanvasElement[];
}

/** A canvas as a published program holds it. */
export interface ProgramCanvas extends Pick<
  BotCanvas,
  "id" | "name" | "width" | "height" | "background"
> {
  args: Omit<CanvasArg, "id" | "sample">[];
  elements: ElementLook[];
}

/**
 * The name of the file the bot sends: Discord refuses some characters, and changes others.
 * The bot picks the format, and changes the extension if it is not WebP.
 */
export function canvasFilename({ name }: Pick<BotCanvas, "name">): string {
  const slug = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "image"}.webp`;
}

export function programCanvas(canvas: BotCanvas): ProgramCanvas {
  const { id, name, width, height, background } = canvas;
  return {
    id,
    name,
    width,
    height,
    background,
    args: canvas.args.map((arg) => ({ name: arg.name, kind: arg.kind, default: arg.default })),
    elements: canvas.elements
      .filter((element) => !element.hidden)
      .map(({ id: _id, name: _name, locked: _locked, hidden: _hidden, ...look }) => look),
  };
}

export function newId(): string {
  return crypto.randomUUID().slice(0, 8);
}

/** Whether a formula can read an argument by this name. */
export function isArgName(name: string): boolean {
  return (
    /^[A-Za-z_]\w*$/.test(name) &&
    name.length <= MAX_CANVAS_ARG_NAME_LENGTH &&
    !["and", "or", "not"].includes(name)
  );
}

/** `Member name` as an argument name: `member_name`. */
export function toArgName(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\W+/g, "_")
    .replace(/^(?=\d)/, "_")
    .slice(0, MAX_CANVAS_ARG_NAME_LENGTH);
}

/** `name`, or the first of `name 2`, `name 3`… that is not taken. */
export function uniqueName(name: string, taken: readonly string[], separator = " "): string {
  if (!taken.includes(name)) {
    return name;
  }
  let number = 2;
  while (taken.includes(`${name}${separator}${number}`)) {
    number += 1;
  }
  return `${name}${separator}${number}`;
}

export function isColor(color: string): boolean {
  return /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(color);
}

/** The most an element can measure, as the bot bounds it. */
export const BOUNDS = {
  position: [-10_000, 10_000],
  size: [0, 10_000],
  angle: [-36_000, 36_000],
  opacity: [0, 100],
  fontSize: [1, 1_000],
  stroke: [0, 500],
  blur: [0, 60],
  shadowOffset: [-200, 200],
} as const satisfies Record<string, readonly [number, number]>;

export type Bound = keyof typeof BOUNDS;

export function bounded(number: number, bound: Bound): number {
  const [min, max] = BOUNDS[bound];
  return Math.min(Math.max(Math.floor(number + 0.5), min), max);
}

/** What to do with each kind of value an element holds. */
export interface Mapper<N> {
  measure(measure: Measure, bound: Bound): N;
  color(color: string): string;
  url(url: string): string;
  text(text: string): string;
}

export function mapPaint<N>(paint: Paint, to: Mapper<N>): Paint<N> {
  switch (paint.type) {
    case "solid":
      return { type: "solid", color: to.color(paint.color) };
    case "linear":
      return {
        type: "linear",
        from: to.color(paint.from),
        to: to.color(paint.to),
        angle: to.measure(paint.angle, "angle"),
      };
    case "radial":
      return { type: "radial", from: to.color(paint.from), to: to.color(paint.to) };
  }
}

function mapShape<N>(shape: Shape, to: Mapper<N>): Shape<N> {
  switch (shape.type) {
    case "text":
      return { ...shape, text: to.text(shape.text), size: to.measure(shape.size, "fontSize") };
    case "image":
      return { ...shape, url: to.url(shape.url), radius: to.measure(shape.radius, "size") };
    case "rectangle":
      return { ...shape, radius: to.measure(shape.radius, "size") };
    case "arc":
      return {
        ...shape,
        start: to.measure(shape.start, "angle"),
        sweep: to.measure(shape.sweep, "angle"),
        thickness: to.measure(shape.thickness, "size"),
      };
    case "ellipse":
    case "path":
      return shape;
  }
}

/** The element with its values changed. Its condition is left to the caller. */
export function mapElement<N>(element: CanvasElement, to: Mapper<N>): CanvasElement<N> {
  const { fill, stroke, shadow } = element;
  return {
    ...element,
    x: to.measure(element.x, "position"),
    y: to.measure(element.y, "position"),
    width: to.measure(element.width, "size"),
    height: to.measure(element.height, "size"),
    rotation: to.measure(element.rotation, "angle"),
    opacity: to.measure(element.opacity, "opacity"),
    fill: fill && mapPaint(fill, to),
    stroke: stroke && { color: to.color(stroke.color), width: to.measure(stroke.width, "stroke") },
    shadow: shadow && {
      color: to.color(shadow.color),
      x: to.measure(shadow.x, "shadowOffset"),
      y: to.measure(shadow.y, "shadowOffset"),
      blur: to.measure(shadow.blur, "blur"),
    },
    shape: mapShape(element.shape, to),
  };
}
