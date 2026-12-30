/** The outlines of rings and drawings, as SVG paths. */
import { PATH_SCALE } from "./canvas.ts";
import type { Frame } from "./edit.ts";

const DEGREE = Math.PI / 180;

/** Part of the ellipse in a frame. Angles go clockwise from the top, in degrees. */
export function arcPath({ x, y, width, height }: Frame, start: number, sweep: number): string {
  const rx = width / 2;
  const ry = height / 2;
  const at = (degrees: number) =>
    `${x + rx + rx * Math.sin(degrees * DEGREE)} ${y + ry - ry * Math.cos(degrees * DEGREE)}`;
  const large = Number(Math.abs(sweep) > 180);
  return `M${at(start)}A${rx} ${ry} 0 ${large} ${Number(sweep > 0)} ${at(start + sweep)}`;
}

/** The line through points whose positions are relative to the frame. */
export function pointsPath(
  points: readonly (readonly [number, number])[],
  frame: Frame,
  closed: boolean,
  smooth: boolean,
): string {
  const placed = points.map(([x, y]) => ({
    x: frame.x + (x / PATH_SCALE) * frame.width,
    y: frame.y + (y / PATH_SCALE) * frame.height,
  }));
  const count = placed.length;
  // Beyond its ends, a closed line goes around and an open one stays there.
  const at = (index: number) =>
    placed[closed ? (index + count) % count : Math.min(Math.max(index, 0), count - 1)];
  let line = `M${placed[0].x} ${placed[0].y}`;
  for (let index = 0; index < (closed ? count : count - 1); index += 1) {
    const to = at(index + 1);
    if (smooth) {
      const before = at(index - 1);
      const from = at(index);
      const after = at(index + 2);
      line += `C${from.x + (to.x - before.x) / 6} ${from.y + (to.y - before.y) / 6} ${to.x - (after.x - from.x) / 6} ${to.y - (after.y - from.y) / 6} ${to.x} ${to.y}`;
    } else {
      line += `L${to.x} ${to.y}`;
    }
  }
  return closed ? `${line}Z` : line;
}
