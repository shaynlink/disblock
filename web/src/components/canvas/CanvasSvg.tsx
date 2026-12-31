import { memo, type ReactNode, type SVGProps, useId, useState } from "react";
import type { CanvasElement, Paint, Stroke } from "../../canvas/canvas.ts";
import type { Frame } from "../../canvas/edit.ts";
import { BASELINE, fitText, FONT_FAMILIES, LINE_HEIGHT, textWidth } from "../../canvas/layout.ts";
import { arcPath, pointsPath } from "../../canvas/paths.ts";
import { type DrawnCanvas, isCanvasImage } from "../../canvas/resolve.ts";
import { useCloudBot } from "../../lib/cloudBot.ts";
import { imageSource } from "../../lib/media.ts";
import { useCanvasFonts } from "./useCanvasFonts.ts";

/*
 * Draws a canvas as the bot does in `crates/server/src/runtime/canvas/svg.rs`: change both
 * together.
 */

/** What stands for an image that could not be loaded. */
const MISSING_IMAGE_COLOR = "#4E5058";

const DEGREE = Math.PI / 180;

function inset({ x, y, width, height }: Frame, by: number): Frame {
  return { x: x + by, y: y + by, width: width - 2 * by, height: height - 2 * by };
}

/** The definition of a paint spread over a frame. A single colour needs none. */
function PaintDefinition({ id, paint, frame }: { id: string; paint: Paint<number>; frame: Frame }) {
  const x = frame.x + frame.width / 2;
  const y = frame.y + frame.height / 2;
  if (paint.type === "solid") {
    return null;
  }
  const stops = (
    <>
      <stop offset="0" stopColor={paint.from} />
      <stop offset="1" stopColor={paint.to} />
    </>
  );
  if (paint.type === "radial") {
    return (
      <radialGradient
        id={id}
        gradientUnits="userSpaceOnUse"
        cx="0"
        cy="0"
        r="1"
        gradientTransform={`translate(${x} ${y}) scale(${Math.max(frame.width / 2, 0.5)} ${Math.max(frame.height / 2, 0.5)})`}
      >
        {stops}
      </radialGradient>
    );
  }
  const cos = Math.cos(paint.angle * DEGREE);
  const sin = Math.sin(paint.angle * DEGREE);
  const half = (frame.width * Math.abs(cos) + frame.height * Math.abs(sin)) / 2;
  return (
    <linearGradient
      id={id}
      gradientUnits="userSpaceOnUse"
      x1={x - cos * half}
      y1={y - sin * half}
      x2={x + cos * half}
      y2={y + sin * half}
    >
      {stops}
    </linearGradient>
  );
}

function paintValue(paint: Paint<number> | null, id: string): string {
  if (!paint) {
    return "none";
  }
  return paint.type === "solid" ? paint.color : `url(#${id})`;
}

type Outline = { type: "ellipse" } | { type: "rectangle"; radius: number };

/** A shape filled up to its frame. */
function Outlined({
  outline,
  frame,
  ...props
}: { outline: Outline; frame: Frame } & SVGProps<SVGEllipseElement & SVGRectElement>) {
  if (outline.type === "ellipse") {
    return (
      <ellipse
        cx={frame.x + frame.width / 2}
        cy={frame.y + frame.height / 2}
        rx={frame.width / 2}
        ry={frame.height / 2}
        {...props}
      />
    );
  }
  const rx = Math.min(Math.max(outline.radius, 0), Math.min(frame.width, frame.height) / 2);
  return <rect {...frame} rx={rx} {...props} />;
}

/** The border of a shape, inside its frame. */
function Border({
  outline,
  frame,
  stroke,
}: {
  outline: Outline;
  frame: Frame;
  stroke: Stroke<number> | null;
}) {
  const width = Math.min(stroke?.width ?? 0, Math.min(frame.width, frame.height) / 2);
  if (!stroke || width <= 0) {
    return null;
  }
  return (
    <Outlined
      outline={
        outline.type === "ellipse"
          ? outline
          : { type: "rectangle", radius: Math.max(outline.radius - width / 2, 0) }
      }
      frame={inset(frame, width / 2)}
      fill="none"
      stroke={stroke.color}
      strokeWidth={width}
    />
  );
}

const ANCHORS = { start: "start", center: "middle", end: "end" } as const;
const SHARE = { start: 0, center: 0.5, end: 1 } as const;

type ShapeOf<T extends string> = Extract<CanvasElement<number>["shape"], { type: T }>;

interface PartProps<T extends string> {
  shape: ShapeOf<T>;
  frame: Frame;
  fill: string;
  stroke: Stroke<number> | null;
}

function TextShape({ shape, frame, fill, stroke }: PartProps<"text">) {
  const { font, bold, align } = shape;
  const { size, lines } = fitText(shape.text, shape.size, frame.width, frame.height, (text) =>
    textWidth(text, font, bold),
  );
  const top =
    frame.y + (frame.height - lines.length * LINE_HEIGHT * size) * SHARE[shape.vertical_align];
  const x = frame.x + frame.width * SHARE[align];
  return lines.map((line, index) => (
    <text
      // oxlint-disable-next-line react/no-array-index-key -- lines have no identity but their place
      key={index}
      x={x}
      y={top + (index * LINE_HEIGHT + BASELINE) * size}
      textAnchor={ANCHORS[align]}
      fontSize={size}
      fontWeight={bold ? 700 : 400}
      fill={fill}
      stroke={stroke?.color ?? "none"}
      strokeWidth={(stroke?.width ?? 0) * 2}
      strokeLinejoin="round"
      paintOrder="stroke"
      style={{
        fontFamily: `"${FONT_FAMILIES[font]}"`,
        fontKerning: "none",
        fontVariantLigatures: "none",
        fontOpticalSizing: "none",
      }}
    >
      {line}
    </text>
  ));
}

function ImageShape({
  shape,
  frame,
  fill,
  stroke,
  clipId,
}: PartProps<"image"> & { clipId: string }) {
  const cloudBot = useCloudBot();
  const url = shape.url.trim();
  const [failed, setFailed] = useState<string | null>(null);
  const missing = !isCanvasImage(url) || failed === url;
  const outline: Outline =
    shape.mask === "ellipse" ? { type: "ellipse" } : { type: "rectangle", radius: shape.radius };
  return (
    <>
      <Outlined
        outline={outline}
        frame={frame}
        fill={missing && fill === "none" ? MISSING_IMAGE_COLOR : fill}
      />
      {!missing && (
        <>
          <clipPath id={clipId}>
            <Outlined outline={outline} frame={frame} />
          </clipPath>
          <g clipPath={`url(#${clipId})`}>
            <image
              {...frame}
              href={imageSource(url, cloudBot)}
              preserveAspectRatio={`xMidYMid ${shape.fit === "cover" ? "slice" : "meet"}`}
              onError={() => setFailed(url)}
            />
          </g>
        </>
      )}
      <Border outline={outline} frame={frame} stroke={stroke} />
    </>
  );
}

function ArcShape({ shape, frame, fill }: PartProps<"arc">) {
  const thickness = Math.min(shape.thickness, Math.min(frame.width, frame.height) / 2);
  const line = inset(frame, thickness / 2);
  const props = {
    fill: "none",
    stroke: fill,
    strokeWidth: thickness,
    strokeLinecap: shape.rounded ? "round" : "butt",
  } as const;
  if (shape.sweep === 0) {
    return null;
  }
  return Math.abs(shape.sweep) >= 360 ? (
    <Outlined outline={{ type: "ellipse" }} frame={line} {...props} />
  ) : (
    <path d={arcPath(line, shape.start, shape.sweep)} {...props} />
  );
}

function ShapeSvg({
  element: { shape, stroke },
  ...props
}: {
  element: CanvasElement<number>;
  frame: Frame;
  fill: string;
  clipId: string;
}) {
  const { frame, fill } = props;
  switch (shape.type) {
    case "text":
      return <TextShape shape={shape} stroke={stroke} {...props} />;
    case "image":
      return <ImageShape shape={shape} stroke={stroke} {...props} />;
    case "rectangle":
    case "ellipse":
      return (
        <>
          <Outlined outline={shape} frame={frame} fill={fill} />
          <Border outline={shape} frame={frame} stroke={stroke} />
        </>
      );
    case "arc":
      return <ArcShape shape={shape} stroke={stroke} {...props} />;
    case "path":
      return (
        <path
          d={pointsPath(shape.points, frame, shape.closed, shape.smooth)}
          fill={fill}
          stroke={stroke && stroke.width > 0 ? stroke.color : "none"}
          strokeWidth={stroke?.width ?? 0}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
  }
}

/** One element, drawn. `fonts` is the result of `useCanvasFonts`. */
export const ElementSvg = memo(function ElementSvg({
  element,
}: {
  element: CanvasElement<number>;
  fonts: number;
}) {
  const id = useId();
  const { x, y, width, height, shape, shadow } = element;
  const frame = { x, y, width, height };
  if (shape.type !== "path" && (width <= 0 || height <= 0)) {
    return null;
  }
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  const reach = shadow
    ? Math.hypot(width, height) * 0.625 +
      (element.stroke?.width ?? 0) +
      2 * shadow.blur +
      Math.max(Math.abs(shadow.x), Math.abs(shadow.y))
    : 0;
  return (
    <g opacity={element.opacity / 100} filter={shadow ? `url(#${id}-shadow)` : undefined}>
      {shadow && (
        <filter
          id={`${id}-shadow`}
          filterUnits="userSpaceOnUse"
          x={centerX - reach}
          y={centerY - reach}
          width={2 * reach}
          height={2 * reach}
          colorInterpolationFilters="sRGB"
        >
          <feDropShadow
            dx={shadow.x}
            dy={shadow.y}
            stdDeviation={shadow.blur / 2}
            floodColor={shadow.color}
          />
        </filter>
      )}
      {element.fill && <PaintDefinition id={`${id}-fill`} paint={element.fill} frame={frame} />}
      <g transform={`rotate(${element.rotation} ${centerX} ${centerY})`}>
        <ShapeSvg
          element={element}
          frame={frame}
          fill={paintValue(element.fill, `${id}-fill`)}
          clipId={`${id}-clip`}
        />
      </g>
    </g>
  );
});

export function BackgroundSvg({ canvas: { width, height, background } }: { canvas: DrawnCanvas }) {
  const id = useId();
  const frame = { x: 0, y: 0, width, height };
  return (
    <>
      {background && (
        <>
          <PaintDefinition id={id} paint={background} frame={frame} />
          <rect {...frame} fill={paintValue(background, id)} />
        </>
      )}
    </>
  );
}

/** A canvas, as its image shows it. */
export function CanvasSvg({
  canvas,
  children,
  ...props
}: { canvas: DrawnCanvas; children?: ReactNode } & SVGProps<SVGSVGElement>) {
  const fonts = useCanvasFonts();
  return (
    <svg viewBox={`0 0 ${canvas.width} ${canvas.height}`} {...props}>
      <BackgroundSvg canvas={canvas} />
      {canvas.elements.map((element) => (
        <ElementSvg key={element.id} element={element} fonts={fonts} />
      ))}
      {children}
    </svg>
  );
}
