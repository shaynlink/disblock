/** What the canvas editor does to a canvas. Nothing here draws or keeps state. */
import {
  ALIGNS,
  type BotCanvas,
  type CanvasArg,
  type CanvasElement,
  type ElementLook,
  mapElement,
  mapPaint,
  type Mapper,
  MAX_CANVAS_ELEMENTS,
  type Measure,
  newId,
  PATH_SCALE,
} from "./canvas.ts";
import { parseFormula, renameInFormula, renameInTemplate, templatePieces } from "./formula.ts";

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TurnedFrame extends Frame {
  rotation: number;
}

export interface Point {
  x: number;
  y: number;
}

const DEGREE = Math.PI / 180;

function turn({ x, y }: Point, degrees: number): Point {
  const cos = Math.cos(degrees * DEGREE);
  const sin = Math.sin(degrees * DEGREE);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

function centerOf({ x, y, width, height }: Frame): Point {
  return { x: x + width / 2, y: y + height / 2 };
}

/** The smallest upright frame around a turned one. */
export function boundsOf(frame: TurnedFrame): Frame {
  const center = centerOf(frame);
  const cos = Math.abs(Math.cos(frame.rotation * DEGREE));
  const sin = Math.abs(Math.sin(frame.rotation * DEGREE));
  const width = frame.width * cos + frame.height * sin;
  const height = frame.width * sin + frame.height * cos;
  return { x: center.x - width / 2, y: center.y - height / 2, width, height };
}

export function unionOf(frames: readonly Frame[]): Frame | null {
  if (frames.length === 0) {
    return null;
  }
  const x = Math.min(...frames.map((frame) => frame.x));
  const y = Math.min(...frames.map((frame) => frame.y));
  return {
    x,
    y,
    width: Math.max(...frames.map((frame) => frame.x + frame.width)) - x,
    height: Math.max(...frames.map((frame) => frame.y + frame.height)) - y,
  };
}

export function overlaps(a: Frame, b: Frame): boolean {
  return (
    a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height
  );
}

/** Whether a point is in a turned frame, or at most `margin` away from a thin one. */
export function contains(frame: TurnedFrame, point: Point, margin: number): boolean {
  const center = centerOf(frame);
  const local = turn({ x: point.x - center.x, y: point.y - center.y }, -frame.rotation);
  return (
    Math.abs(local.x) <= Math.max(frame.width / 2, margin) &&
    Math.abs(local.y) <= Math.max(frame.height / 2, margin)
  );
}

/** A handle: which sides it moves. -1 is left or top, 1 is right or bottom. */
export interface Handle {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}

export const HANDLES: readonly Handle[] = ([-1, 0, 1] as const).flatMap((y) =>
  ([-1, 0, 1] as const).filter((x) => x !== 0 || y !== 0).map((x): Handle => ({ x, y })),
);

/** Where a handle is, the frame's rotation included. */
export function handlePoint(frame: TurnedFrame, handle: Handle): Point {
  const center = centerOf(frame);
  const offset = turn(
    { x: (handle.x * frame.width) / 2, y: (handle.y * frame.height) / 2 },
    frame.rotation,
  );
  return { x: center.x + offset.x, y: center.y + offset.y };
}

/** The frame once its handle moved by `by`. The opposite side stays where it is. */
export function resizeFrame(
  frame: TurnedFrame,
  handle: Handle,
  by: Point,
  keepRatio: boolean,
): Frame {
  const local = turn(by, -frame.rotation);
  let width = Math.max(frame.width + handle.x * local.x, 1);
  let height = Math.max(frame.height + handle.y * local.y, 1);
  if (keepRatio && frame.width > 0 && frame.height > 0) {
    const scale =
      handle.x !== 0 && handle.y !== 0
        ? Math.max(width / frame.width, height / frame.height)
        : handle.x !== 0
          ? width / frame.width
          : height / frame.height;
    width = Math.max(frame.width * scale, 1);
    height = Math.max(frame.height * scale, 1);
  }
  width = Math.round(width);
  height = Math.round(height);
  const shift = turn(
    { x: (handle.x * (width - frame.width)) / 2, y: (handle.y * (height - frame.height)) / 2 },
    frame.rotation,
  );
  const center = centerOf(frame);
  return {
    x: Math.round(center.x + shift.x - width / 2),
    y: Math.round(center.y + shift.y - height / 2),
    width,
    height,
  };
}

/** The angle of a frame whose top handle is held at `point`, snapped to straight ones. */
export function rotationTowards(frame: Frame, point: Point, inSteps: boolean): number {
  const center = centerOf(frame);
  const angle = Math.atan2(point.y - center.y, point.x - center.x) / DEGREE + 90;
  const step = inSteps ? 15 : 45;
  const near = Math.round(angle / step) * step;
  const snapped = inSteps || Math.abs(angle - near) < 3 ? near : Math.round(angle);
  return ((snapped % 360) + 360) % 360;
}

export interface Snap {
  /** How far to move for the lines to meet. */
  x: number;
  y: number;
  /** The lines that meet, to show. */
  guides: { axis: "x" | "y"; at: number }[];
}

function nearest(positions: readonly number[], targets: readonly number[], tolerance: number) {
  let best: { by: number; at: number } | null = null;
  for (const position of positions) {
    for (const at of targets) {
      const by = at - position;
      if (Math.abs(by) <= tolerance && (!best || Math.abs(by) < Math.abs(best.by))) {
        best = { by, at };
      }
    }
  }
  return best;
}

/** Brings a moving frame on the sides and centres of the others, when it is close to them. */
export function snapFrame(moving: Frame, others: readonly Frame[], tolerance: number): Snap {
  const lines = (from: number, size: number) => [from, from + size / 2, from + size];
  const x = nearest(
    lines(moving.x, moving.width),
    others.flatMap((frame) => lines(frame.x, frame.width)),
    tolerance,
  );
  const y = nearest(
    lines(moving.y, moving.height),
    others.flatMap((frame) => lines(frame.y, frame.height)),
    tolerance,
  );
  return {
    x: x?.by ?? 0,
    y: y?.by ?? 0,
    guides: [
      ...(x ? [{ axis: "x" as const, at: x.at }] : []),
      ...(y ? [{ axis: "y" as const, at: y.at }] : []),
    ],
  };
}

/** The measure, changed unless a formula gives it. */
function set(measure: Measure, value: number): Measure {
  return typeof measure === "number" ? Math.round(value) : measure;
}

export function moveElement(element: CanvasElement, by: Point): CanvasElement {
  return {
    ...element,
    x: typeof element.x === "number" ? set(element.x, element.x + by.x) : element.x,
    y: typeof element.y === "number" ? set(element.y, element.y + by.y) : element.y,
  };
}

export function placeElement(element: CanvasElement, frame: Frame): CanvasElement {
  return {
    ...element,
    x: set(element.x, frame.x),
    y: set(element.y, frame.y),
    width: set(element.width, frame.width),
    height: set(element.height, frame.height),
  };
}

export type Edge = "left" | "center" | "right" | "top" | "middle" | "bottom";
export const EDGES: readonly Edge[] = ["left", "center", "right", "top", "middle", "bottom"];

/** How far to move `frame` to line it up with an edge of `area`. */
export function alignTo(frame: Frame, area: Frame, edge: Edge): Point {
  switch (edge) {
    case "left":
      return { x: area.x - frame.x, y: 0 };
    case "center":
      return { x: area.x + (area.width - frame.width) / 2 - frame.x, y: 0 };
    case "right":
      return { x: area.x + area.width - frame.width - frame.x, y: 0 };
    case "top":
      return { x: 0, y: area.y - frame.y };
    case "middle":
      return { x: 0, y: area.y + (area.height - frame.height) / 2 - frame.y };
    case "bottom":
      return { x: 0, y: area.y + area.height - frame.height - frame.y };
  }
}

export type Layering = "front" | "forward" | "backward" | "back";

/** Moves the chosen elements in front of, or behind, the others. */
export function reorder(
  elements: readonly CanvasElement[],
  chosen: ReadonlySet<string>,
  to: Layering,
): CanvasElement[] {
  const isChosen = ({ id }: CanvasElement) => chosen.has(id);
  const moved = elements.filter(isChosen);
  const others = elements.filter((element) => !isChosen(element));
  if (to === "front") {
    return [...others, ...moved];
  }
  if (to === "back") {
    return [...moved, ...others];
  }
  const next = [...elements];
  const indexes = elements.map((_, index) => index);
  for (const index of to === "forward" ? indexes.toReversed() : indexes) {
    const swap = index + (to === "forward" ? 1 : -1);
    if (isChosen(next[index]) && next[swap] && !isChosen(next[swap])) {
      [next[index], next[swap]] = [next[swap], next[index]];
    }
  }
  return next;
}

/** Puts the element `id` at the place of `target` in the layers. */
export function moveLayer(
  elements: readonly CanvasElement[],
  id: string,
  target: string,
): CanvasElement[] {
  const from = elements.findIndex((element) => element.id === id);
  const to = elements.findIndex((element) => element.id === target);
  if (from < 0 || to < 0 || from === to) {
    return [...elements];
  }
  const next = elements.toSpliced(from, 1);
  next.splice(to, 0, elements[from]);
  return next;
}

/** Changes how formulas name the arguments, everywhere the element reads them. */
function renamer(from: string, to: string): Mapper<Measure> {
  const template = (text: string) => renameInTemplate(text, from, to);
  return {
    measure: (measure) =>
      typeof measure === "string" ? renameInFormula(measure, from, to) : measure,
    color: template,
    url: template,
    text: template,
  };
}

export function changeArg(
  canvas: BotCanvas,
  id: string,
  change: Partial<Omit<CanvasArg, "id">>,
): BotCanvas {
  const before = canvas.args.find((arg) => arg.id === id);
  if (!before) {
    return canvas;
  }
  const args = canvas.args.map((arg) => (arg.id === id ? { ...arg, ...change } : arg));
  const isShared = canvas.args.filter((arg) => arg.name === before.name).length > 1;
  if (change.name === undefined || change.name === before.name || !before.name || isShared) {
    return { ...canvas, args };
  }
  const to = renamer(before.name, change.name);
  return {
    ...canvas,
    args,
    background: canvas.background && mapPaint(canvas.background, to),
    elements: canvas.elements.map((element) => ({
      ...mapElement(element, to),
      visible_if:
        element.visible_if && renameInFormula(element.visible_if, before.name, change.name ?? ""),
    })),
  };
}

/** The arguments an element reads. */
export function readNames(element: CanvasElement): Set<string> {
  const names = new Set<string>();
  const formula = (source: string) => {
    try {
      parseFormula(source).names.forEach((name) => names.add(name));
    } catch {
      // A formula being written reads nothing yet.
    }
  };
  const template = (text: string) => {
    templatePieces(text).forEach(({ kind, value }) => kind === "formula" && formula(value));
    return text;
  };
  mapElement<Measure>(element, {
    measure: (measure) => {
      if (typeof measure === "string") {
        formula(measure);
      }
      return measure;
    },
    color: template,
    url: template,
    text: template,
  });
  if (element.visible_if) {
    formula(element.visible_if);
  }
  return names;
}

export interface Clip {
  elements: CanvasElement[];
  /** The arguments the elements read, for canvases that lack them. */
  args: CanvasArg[];
}

export function copyElements(canvas: BotCanvas, chosen: ReadonlySet<string>): Clip {
  const elements = canvas.elements.filter(({ id }) => chosen.has(id));
  const names = new Set(elements.flatMap((element) => [...readNames(element)]));
  return { elements, args: canvas.args.filter(({ name }) => names.has(name)) };
}

/** Adds elements in front of the others, with the arguments they need. */
export function pasteElements(
  canvas: BotCanvas,
  { elements, args }: Clip,
  offset: number,
): { canvas: BotCanvas; added: string[] } {
  const room = Math.max(MAX_CANVAS_ELEMENTS - canvas.elements.length, 0);
  const pasted = elements
    .slice(0, room)
    .map((element) => ({ ...moveElement(element, { x: offset, y: offset }), id: newId() }));
  const missing = args.filter(({ name }) => !canvas.args.some((arg) => arg.name === name));
  return {
    canvas: {
      ...canvas,
      args: [...canvas.args, ...missing.map((arg) => ({ ...arg, id: newId() }))],
      elements: [...canvas.elements, ...pasted],
    },
    added: pasted.map(({ id }) => id),
  };
}

/** A shape fills its frame: points given anywhere become a frame and places in it. */
export function framePoints(points: readonly Point[]): {
  frame: Frame;
  points: [number, number][];
} {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const x = Math.round(Math.min(...xs));
  const y = Math.round(Math.min(...ys));
  const width = Math.round(Math.max(...xs) - x);
  const height = Math.round(Math.max(...ys) - y);
  const place = (at: number, from: number, size: number) =>
    size === 0
      ? 0
      : Math.min(Math.max(Math.round(((at - from) / size) * PATH_SCALE), 0), PATH_SCALE);
  return {
    frame: { x, y, width, height },
    points: points.map((point) => [place(point.x, x, width), place(point.y, y, height)]),
  };
}

/** Leaves out the points of a drawing that are less than `tolerance` away from its line. */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length < 3) {
    return [...points];
  }
  const first = points[0];
  const last = points[points.length - 1];
  const length = Math.hypot(last.x - first.x, last.y - first.y);
  let farthest = 0;
  let distance = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const { x, y } = points[index];
    const away =
      length === 0
        ? Math.hypot(x - first.x, y - first.y)
        : Math.abs((last.x - first.x) * (first.y - y) - (first.x - x) * (last.y - first.y)) /
          length;
    if (away > distance) {
      farthest = index;
      distance = away;
    }
  }
  return distance <= tolerance
    ? [first, last]
    : [
        ...simplify(points.slice(0, farthest + 1), tolerance).slice(0, -1),
        ...simplify(points.slice(farthest), tolerance),
      ];
}

/** Changes the size of a canvas, and that of what it shows when asked to. */
export function resizeCanvas(
  canvas: BotCanvas,
  width: number,
  height: number,
  scaleContent: boolean,
): BotCanvas {
  const resized = { ...canvas, width, height };
  if (!scaleContent || canvas.width <= 0 || canvas.height <= 0) {
    return resized;
  }
  const scale = Math.min(width / canvas.width, height / canvas.height);
  const left = (width - canvas.width * scale) / 2;
  const top = (height - canvas.height * scale) / 2;
  const scaled = (measure: Measure): Measure =>
    typeof measure === "number" ? Math.round(measure * scale) : `(${measure}) * ${round(scale)}`;
  const shifted = (measure: Measure, by: number): Measure =>
    typeof measure === "number"
      ? Math.round(measure * scale + by)
      : `(${measure}) * ${round(scale)} + ${round(by)}`;
  const same = (text: string) => text;
  const lengths = ["size", "fontSize", "stroke", "blur", "shadowOffset"];
  return {
    ...resized,
    elements: canvas.elements.map((element) => ({
      ...mapElement<Measure>(element, {
        measure: (measure, bound) => (lengths.includes(bound) ? scaled(measure) : measure),
        color: same,
        url: same,
        text: same,
      }),
      x: shifted(element.x, left),
      y: shifted(element.y, top),
    })),
  };
}

function round(number: number): number {
  return Math.round(number * 1_000) / 1_000;
}

export type DrawingTool =
  | "text"
  | "image"
  | "rectangle"
  | "ellipse"
  | "ring"
  | "line"
  | "triangle"
  | "star"
  | "pencil";

const INK = "#FFFFFF";
const ACCENT = "#5865F2";

function star(points: number, inner: number): [number, number][] {
  const half = PATH_SCALE / 2;
  return Array.from({ length: points * 2 }, (_, index) => {
    const radius = index % 2 === 0 ? half : half * inner;
    const angle = (index * Math.PI) / points;
    return [
      Math.round(half + radius * Math.sin(angle)),
      Math.round(half - radius * Math.cos(angle)),
    ];
  });
}

const PLAIN: Omit<CanvasElement, "id" | "shape" | keyof Frame> = {
  name: "",
  locked: false,
  hidden: false,
  rotation: 0,
  opacity: 100,
  visible_if: null,
  fill: null,
  stroke: null,
  shadow: null,
};

export function makeElement(
  look: Partial<Omit<CanvasElement, "id">> & Pick<ElementLook, "shape" | keyof Frame>,
): CanvasElement {
  return { ...PLAIN, ...look, id: newId() };
}

/** The size of an element added with a click instead of being drawn. */
export function startingSize(
  tool: DrawingTool,
  canvas: Pick<BotCanvas, "width" | "height">,
): { width: number; height: number } {
  const side = Math.round(Math.min(canvas.width, canvas.height) / 3);
  switch (tool) {
    case "text":
      return { width: Math.round(canvas.width / 2), height: Math.round(side / 2) };
    case "line":
      return { width: Math.round(canvas.width / 3), height: 0 };
    case "rectangle":
      return { width: side * 2, height: side };
    default:
      return { width: side, height: side };
  }
}

/** The element a tool draws in a frame. */
export function drawElement(
  tool: Exclude<DrawingTool, "line" | "pencil">,
  frame: Frame,
  text: string,
): CanvasElement {
  const fill = { type: "solid", color: ACCENT } as const;
  switch (tool) {
    case "text":
      return makeElement({
        ...frame,
        fill: { type: "solid", color: INK },
        shape: {
          type: "text",
          text,
          font: "inter",
          bold: true,
          size: Math.max(Math.round(frame.height * 0.7), 8),
          align: ALIGNS[0],
          vertical_align: ALIGNS[1],
        },
      });
    case "image":
      return makeElement({
        ...frame,
        shape: { type: "image", url: "", fit: "cover", mask: "rectangle", radius: 0 },
      });
    case "rectangle":
      return makeElement({ ...frame, fill, shape: { type: "rectangle", radius: 0 } });
    case "ellipse":
      return makeElement({ ...frame, fill, shape: { type: "ellipse" } });
    case "ring":
      return makeElement({
        ...frame,
        fill,
        shape: {
          type: "arc",
          start: 0,
          sweep: 270,
          thickness: Math.max(Math.round(Math.min(frame.width, frame.height) / 8), 1),
          rounded: true,
        },
      });
    case "triangle":
      return makeElement({
        ...frame,
        fill,
        shape: {
          type: "path",
          points: [
            [PATH_SCALE / 2, 0],
            [PATH_SCALE, PATH_SCALE],
            [0, PATH_SCALE],
          ],
          closed: true,
          smooth: false,
        },
      });
    case "star":
      return makeElement({
        ...frame,
        fill,
        shape: { type: "path", points: star(5, 0.4), closed: true, smooth: false },
      });
  }
}

/** A line through the points. A drawing by hand is smoothed. */
export function drawLine(points: readonly Point[], smooth: boolean): CanvasElement {
  const placed = framePoints(points);
  return makeElement({
    ...placed.frame,
    stroke: { color: INK, width: 4 },
    shape: { type: "path", points: placed.points, closed: false, smooth },
  });
}
