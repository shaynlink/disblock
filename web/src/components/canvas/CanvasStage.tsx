import { type PointerEvent, type RefObject, useMemo, useRef, useState } from "react";
import { type BotCanvas, type CanvasElement, MAX_CANVAS_PATH_POINTS } from "../../canvas/canvas.ts";
import type { CanvasCopy } from "../../canvas/copy.ts";
import {
  boundsOf,
  contains,
  drawElement,
  drawLine,
  type DrawingTool,
  type Frame,
  framePoints,
  type Handle,
  handlePoint,
  HANDLES,
  moveElement,
  overlaps,
  placeElement,
  type Point,
  resizeFrame,
  rotationTowards,
  simplify,
  type Snap,
  snapFrame,
  startingSize,
  type TurnedFrame,
  unionOf,
} from "../../canvas/edit.ts";
import { pointsPath } from "../../canvas/paths.ts";
import { type ArgValues, isShown, resolveCanvas, resolveElement } from "../../canvas/resolve.ts";
import { BackgroundSvg, ElementSvg } from "./CanvasSvg.tsx";
import { useCanvasFonts } from "./useCanvasFonts.ts";

export type Tool = "select" | DrawingTool;

/** How near an edge has to come to another to line up with it, in screen pixels. */
const SNAP_DISTANCE = 6;
/** A pointer that moved less clicked. */
const CLICK_DISTANCE = 3;
const HANDLE_SIZE = 9;
const ROTATE_DISTANCE = 24;
const ACCENT = "#5865F2";
const GUIDE = "#EB459E";

type Gesture =
  | { kind: "move"; start: Point; origin: BotCanvas; ids: ReadonlySet<string>; bounds: Frame }
  | {
      kind: "resize";
      start: Point;
      origin: BotCanvas;
      id: string;
      frame: TurnedFrame;
      handle: Handle;
    }
  | { kind: "rotate"; origin: BotCanvas; id: string; frame: TurnedFrame }
  | { kind: "mark"; start: Point; kept: ReadonlySet<string> }
  | { kind: "draw"; tool: DrawingTool; start: Point; points: Point[] }
  | { kind: "pan"; clientX: number; clientY: number; left: number; top: number };

/** What a gesture shows over the canvas. */
type Trace =
  | { kind: "guides"; guides: Snap["guides"] }
  | { kind: "frame"; frame: Frame }
  | { kind: "line"; points: Point[] };

const resolved = new WeakMap<ArgValues, WeakMap<CanvasElement, CanvasElement<number>>>();

/** An element with its formulas worked out. Those that did not change are not drawn again. */
function resolveOnce(element: CanvasElement, values: ArgValues): CanvasElement<number> {
  let known = resolved.get(values);
  if (!known) {
    known = new WeakMap();
    resolved.set(values, known);
  }
  const drawn = known.get(element) ?? resolveElement(element, values);
  known.set(element, drawn);
  return drawn;
}

function frameBetween(from: Point, to: Point, square: boolean): Frame {
  let width = Math.abs(to.x - from.x);
  let height = Math.abs(to.y - from.y);
  if (square) {
    width = Math.max(width, height);
    height = width;
  }
  return {
    x: Math.round(to.x < from.x ? from.x - width : from.x),
    y: Math.round(to.y < from.y ? from.y - height : from.y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** Keeps a line horizontal, vertical or diagonal. */
function straighten(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const angle =
    Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: from.x + length * Math.cos(angle), y: from.y + length * Math.sin(angle) };
}

const CURSORS = ["ns-resize", "nesw-resize", "ew-resize", "nwse-resize"] as const;

function handleCursor(handle: Handle, rotation: number): string {
  const direction = (Math.atan2(handle.x, -handle.y) * 180) / Math.PI + rotation;
  return CURSORS[((Math.round(direction / 45) % 4) + 4) % 4];
}

export function CanvasStage({
  canvas,
  values,
  selection,
  tool,
  zoom,
  isPanning,
  scroller,
  copy,
  onEdit,
  onSelect,
  onToolUsed,
  onOpenText,
}: {
  canvas: BotCanvas;
  values: ArgValues;
  selection: ReadonlySet<string>;
  tool: Tool;
  zoom: number;
  /** The space bar is held: dragging moves the view. */
  isPanning: boolean;
  scroller: RefObject<HTMLDivElement | null>;
  copy: CanvasCopy;
  onEdit: (canvas: BotCanvas, key: string, selection?: Iterable<string>) => void;
  onSelect: (ids: Iterable<string>) => void;
  onToolUsed: () => void;
  onOpenText: () => void;
}) {
  const fonts = useCanvasFonts();
  const overlay = useRef<SVGSVGElement>(null);
  const gesture = useRef<{ what: Gesture; key: string } | null>(null);
  const gestures = useRef(0);
  const [trace, setTrace] = useState<Trace | null>(null);
  const background = useMemo(
    () => resolveCanvas({ ...canvas, elements: [] }, values),
    [canvas, values],
  );
  const elements = canvas.elements
    .filter((element) => !element.hidden)
    .map((element) => ({
      element,
      drawn: resolveOnce(element, values),
      // An element whose condition is false is still there to be selected.
      isShown: isShown(element, values),
    }));
  const chosen = elements.filter(({ element }) => selection.has(element.id));
  const single = chosen.length === 1 && !chosen[0].element.locked ? chosen[0].drawn : null;

  const pointAt = (event: PointerEvent): Point => {
    const box = overlay.current?.getBoundingClientRect();
    return {
      x: (event.clientX - (box?.left ?? 0)) / zoom,
      y: (event.clientY - (box?.top ?? 0)) / zoom,
    };
  };

  const elementAt = (point: Point): CanvasElement | undefined =>
    elements.findLast(
      ({ element, drawn }) => !element.locked && contains(drawn, point, SNAP_DISTANCE / zoom),
    )?.element;

  const begin = (event: PointerEvent, what: Gesture) => {
    gestures.current += 1;
    gesture.current = { what, key: `gesture ${gestures.current}` };
    overlay.current?.setPointerCapture(event.pointerId);
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    const view = scroller.current;
    if (view && (event.button === 1 || isPanning)) {
      event.preventDefault();
      begin(event, {
        kind: "pan",
        clientX: event.clientX,
        clientY: event.clientY,
        left: view.scrollLeft,
        top: view.scrollTop,
      });
      return;
    }
    if (event.button !== 0) {
      return;
    }
    const start = pointAt(event);
    if (tool !== "select") {
      begin(event, { kind: "draw", tool, start, points: [start] });
      return;
    }
    const target = elementAt(start);
    const isAdding = event.shiftKey || event.metaKey || event.ctrlKey;
    if (!target) {
      const kept = isAdding ? selection : new Set<string>();
      onSelect(kept);
      begin(event, { kind: "mark", start, kept });
      return;
    }
    let ids = selection;
    if (isAdding) {
      ids = selection.has(target.id)
        ? new Set([...selection].filter((id) => id !== target.id))
        : new Set([...selection, target.id]);
      onSelect(ids);
    } else if (!selection.has(target.id)) {
      ids = new Set([target.id]);
      onSelect(ids);
    }
    const moving = elements.filter(({ element }) => ids.has(element.id) && !element.locked);
    const bounds = unionOf(moving.map(({ drawn }) => boundsOf(drawn)));
    if (bounds) {
      begin(event, {
        kind: "move",
        start,
        origin: canvas,
        ids: new Set(moving.map(({ element }) => element.id)),
        bounds,
      });
    }
  };

  const change = (
    origin: BotCanvas,
    key: string,
    edit: (element: CanvasElement) => CanvasElement,
  ) => {
    onEdit({ ...origin, elements: origin.elements.map(edit) }, key);
  };

  const snapTargets = (moving: ReadonlySet<string>): Frame[] => [
    { x: 0, y: 0, width: canvas.width, height: canvas.height },
    ...elements
      .filter(({ element }) => !moving.has(element.id))
      .map(({ drawn }) => boundsOf(drawn)),
  ];

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const current = gesture.current;
    if (!current) {
      return;
    }
    const { what, key } = current;
    const point = pointAt(event);
    const isFree = event.altKey;
    switch (what.kind) {
      case "pan": {
        const view = scroller.current;
        if (view) {
          view.scrollTo(
            what.left - (event.clientX - what.clientX),
            what.top - (event.clientY - what.clientY),
          );
        }
        return;
      }
      case "move": {
        const by = { x: point.x - what.start.x, y: point.y - what.start.y };
        if (Math.hypot(by.x, by.y) * zoom < CLICK_DISTANCE && !trace) {
          return;
        }
        if (event.shiftKey) {
          by[Math.abs(by.x) > Math.abs(by.y) ? "y" : "x"] = 0;
        }
        const moved = { ...what.bounds, x: what.bounds.x + by.x, y: what.bounds.y + by.y };
        const snap = isFree
          ? { x: 0, y: 0, guides: [] }
          : snapFrame(moved, snapTargets(what.ids), SNAP_DISTANCE / zoom);
        setTrace({ kind: "guides", guides: snap.guides });
        change(what.origin, key, (element) =>
          what.ids.has(element.id)
            ? moveElement(element, { x: by.x + snap.x, y: by.y + snap.y })
            : element,
        );
        return;
      }
      case "resize": {
        const by = { x: point.x - what.start.x, y: point.y - what.start.y };
        const { frame, handle } = what;
        if (!isFree && frame.rotation % 360 === 0) {
          const side = {
            x: handle.x < 0 ? frame.x + by.x : frame.x + frame.width + by.x,
            y: handle.y < 0 ? frame.y + by.y : frame.y + frame.height + by.y,
            width: 0,
            height: 0,
          };
          const snap = snapFrame(side, snapTargets(new Set([what.id])), SNAP_DISTANCE / zoom);
          const guides = snap.guides.filter(({ axis }) => handle[axis] !== 0);
          by.x += handle.x === 0 ? 0 : snap.x;
          by.y += handle.y === 0 ? 0 : snap.y;
          setTrace({ kind: "guides", guides });
        }
        const resizedFrame = resizeFrame(frame, handle, by, event.shiftKey);
        change(what.origin, key, (element) =>
          element.id === what.id ? placeElement(element, resizedFrame) : element,
        );
        return;
      }
      case "rotate": {
        const rotation = rotationTowards(what.frame, point, event.shiftKey);
        change(what.origin, key, (element) =>
          element.id === what.id ? { ...element, rotation } : element,
        );
        return;
      }
      case "mark": {
        const frame = frameBetween(what.start, point, false);
        setTrace({ kind: "frame", frame });
        const marked = elements.filter(
          ({ element, drawn }) => !element.locked && overlaps(boundsOf(drawn), frame),
        );
        onSelect([...what.kept, ...marked.map(({ element }) => element.id)]);
        return;
      }
      case "draw": {
        if (what.tool === "pencil") {
          what.points.push(point);
          setTrace({ kind: "line", points: [...what.points] });
        } else if (what.tool === "line") {
          what.points = [what.start, event.shiftKey ? straighten(what.start, point) : point];
          setTrace({ kind: "line", points: what.points });
        } else {
          what.points = [what.start, point];
          setTrace({ kind: "frame", frame: frameBetween(what.start, point, event.shiftKey) });
        }
      }
    }
  };

  const finishDrawing = (
    { tool: used, start, points }: Extract<Gesture, { kind: "draw" }>,
    key: string,
    square: boolean,
  ) => {
    const end = points[points.length - 1];
    const isClick =
      points.length < 2 || Math.hypot(end.x - start.x, end.y - start.y) * zoom < CLICK_DISTANCE;
    let element: CanvasElement;
    if (used === "pencil") {
      if (points.length < 3) {
        return;
      }
      const line = simplify(points, 1 / zoom).slice(0, MAX_CANVAS_PATH_POINTS);
      element = drawLine(line, true);
    } else {
      const size = startingSize(used, canvas);
      if (used === "line") {
        element = drawLine(
          isClick ? [start, { x: start.x + size.width, y: start.y }] : points,
          false,
        );
      } else {
        const frame = isClick
          ? {
              ...size,
              x: Math.round(start.x - size.width / 2),
              y: Math.round(start.y - size.height / 2),
            }
          : frameBetween(start, end, square);
        element = drawElement(
          used,
          { ...frame, width: Math.max(frame.width, 1), height: Math.max(frame.height, 1) },
          copy.newText,
        );
      }
    }
    onEdit({ ...canvas, elements: [...canvas.elements, element] }, key, [element.id]);
    onToolUsed();
    if (used === "text") {
      onOpenText();
    }
  };

  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const current = gesture.current;
    gesture.current = null;
    setTrace(null);
    if (current?.what.kind === "draw") {
      finishDrawing(current.what, current.key, event.shiftKey);
    }
  };

  const startHandle = (event: PointerEvent, handle: Handle | null) => {
    if (!single || event.button !== 0 || isPanning) {
      return;
    }
    event.stopPropagation();
    const { x, y, width, height, rotation, id } = single;
    const frame = { x, y, width, height, rotation };
    begin(
      event,
      handle
        ? { kind: "resize", start: pointAt(event), origin: canvas, id, frame, handle }
        : { kind: "rotate", origin: canvas, id, frame },
    );
  };

  const unit = 1 / zoom;
  const size = {
    width: canvas.width * zoom,
    height: canvas.height * zoom,
  };
  const viewBox = `0 0 ${canvas.width} ${canvas.height}`;
  return (
    <div
      className="relative shrink-0 shadow-pop"
      style={{
        ...size,
        // The checkerboard of transparency.
        background: "repeating-conic-gradient(#8083874d 0 25%, #a5aa9c1a 0 50%) 0 0 / 16px 16px",
      }}
    >
      <svg {...size} viewBox={viewBox} className="block" aria-hidden="true">
        <BackgroundSvg canvas={background} />
        {elements.map(
          ({ drawn, isShown: shown }) =>
            (shown || selection.has(drawn.id)) && (
              <g key={drawn.id} opacity={shown ? undefined : 0.35}>
                <ElementSvg element={drawn} fonts={fonts} />
              </g>
            ),
        )}
      </svg>
      <svg
        ref={overlay}
        {...size}
        viewBox={viewBox}
        role="img"
        aria-label={copy.stage}
        className="absolute inset-0 touch-none overflow-visible"
        style={{ cursor: isPanning ? "grab" : tool === "select" ? "default" : "crosshair" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onOpenText}
      >
        {/* Catches the pointer around the canvas, where elements can also be. */}
        <rect
          x={-canvas.width}
          y={-canvas.height}
          width={canvas.width * 3}
          height={canvas.height * 3}
          fill="transparent"
        />
        {chosen.map(({ drawn }) => (
          <SelectedFrame key={drawn.id} frame={drawn} unit={unit} />
        ))}
        {single && tool === "select" && (
          <Handles frame={single} unit={unit} onStart={startHandle} />
        )}
        {trace?.kind === "guides" &&
          trace.guides.map(({ axis, at }) => (
            <line
              key={axis}
              {...(axis === "x"
                ? { x1: at, x2: at, y1: 0, y2: canvas.height }
                : { x1: 0, x2: canvas.width, y1: at, y2: at })}
              stroke={GUIDE}
              strokeWidth={unit}
            />
          ))}
        {trace?.kind === "frame" && (
          <rect
            {...trace.frame}
            fill={`${ACCENT}22`}
            stroke={ACCENT}
            strokeWidth={unit}
            strokeDasharray={`${4 * unit} ${3 * unit}`}
          />
        )}
        {trace?.kind === "line" && <LineTrace points={trace.points} unit={unit} />}
      </svg>
    </div>
  );
}

function LineTrace({ points, unit }: { points: Point[]; unit: number }) {
  const { frame, points: placed } = framePoints(points);
  return (
    <path
      d={pointsPath(placed, frame, false, false)}
      fill="none"
      stroke={ACCENT}
      strokeWidth={2 * unit}
      strokeLinecap="round"
    />
  );
}

function SelectedFrame({ frame, unit }: { frame: TurnedFrame; unit: number }) {
  const { x, y, width, height, rotation } = frame;
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      transform={`rotate(${rotation} ${x + width / 2} ${y + height / 2})`}
      fill="none"
      stroke={ACCENT}
      strokeWidth={1.5 * unit}
      pointerEvents="none"
    />
  );
}

function Handles({
  frame,
  unit,
  onStart,
}: {
  frame: TurnedFrame;
  unit: number;
  onStart: (event: PointerEvent, handle: Handle | null) => void;
}) {
  const top = handlePoint(frame, { x: 0, y: -1 });
  const knob = handlePoint(
    {
      ...frame,
      y: frame.y - ROTATE_DISTANCE * unit,
      height: frame.height + 2 * ROTATE_DISTANCE * unit,
    },
    { x: 0, y: -1 },
  );
  const side = HANDLE_SIZE * unit;
  // Small elements only keep their corners: the others would cover them.
  const isSmall = Math.min(frame.width, frame.height) < side * 4;
  return (
    <>
      <line x1={top.x} y1={top.y} x2={knob.x} y2={knob.y} stroke={ACCENT} strokeWidth={unit} />
      <circle
        data-handle="rotate"
        cx={knob.x}
        cy={knob.y}
        r={side / 2}
        fill="#FFFFFF"
        stroke={ACCENT}
        strokeWidth={1.5 * unit}
        className="cursor-grab"
        onPointerDown={(event) => onStart(event, null)}
      />
      {HANDLES.filter((handle) => !isSmall || (handle.x !== 0 && handle.y !== 0)).map((handle) => {
        const { x, y } = handlePoint(frame, handle);
        return (
          <rect
            key={`${handle.x} ${handle.y}`}
            data-handle={`${handle.x} ${handle.y}`}
            x={x - side / 2}
            y={y - side / 2}
            width={side}
            height={side}
            rx={2 * unit}
            transform={`rotate(${frame.rotation} ${x} ${y})`}
            fill="#FFFFFF"
            stroke={ACCENT}
            strokeWidth={1.5 * unit}
            style={{ cursor: handleCursor(handle, frame.rotation) }}
            onPointerDown={(event) => onStart(event, handle)}
          />
        );
      })}
    </>
  );
}
