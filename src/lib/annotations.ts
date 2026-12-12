/**
 * Board annotations (Chess.com-style arrows and square highlights).
 * Pure helpers - annotations are purely visual and never touch the chess position.
 */

export type AnnColor = "green" | "red" | "blue" | "yellow";

export const ANN_COLORS: Record<AnnColor, { label: string; hex: string }> = {
  green: { label: "Green", hex: "#2e9e44" },
  red: { label: "Red", hex: "#e5483b" },
  blue: { label: "Blue", hex: "#2f7fd8" },
  yellow: { label: "Yellow", hex: "#f2c230" },
};

export const ANN_COLOR_ORDER: AnnColor[] = ["green", "red", "blue", "yellow"];
export const DEFAULT_ANN_COLOR: AnnColor = "yellow";

export type AnnotationStyle = "chesscom" | "classic";
export function annotationColorsFromModifiers(
  e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  base: AnnColor,
  style: AnnotationStyle,
): { arrow: AnnColor; square: AnnColor } {
  if (style === "chesscom") {
    if (e.shiftKey) return { arrow: "green", square: "green" };
    if (e.ctrlKey || e.metaKey) return { arrow: "red", square: "yellow" };
    if (e.altKey) return { arrow: "blue", square: "blue" };
    return { arrow: base, square: "red" };
  }
  const color = colorFromModifiers(e, base);
  return { arrow: color, square: color };
}

export interface AnnArrow {
  from: string;
  to: string;
  color: AnnColor;
}
export interface AnnSquare {
  square: string;
  color: AnnColor;
}
export interface Annotations {
  arrows: AnnArrow[];
  squares: AnnSquare[];
}

export const EMPTY_ANNOTATIONS: Annotations = { arrows: [], squares: [] };

export const annotationCount = (a: Annotations) => a.arrows.length + a.squares.length;

export interface Pt {
  x: number;
  y: number;
}

const FILES = "abcdefgh";

/** Centre of a square in board units (0..8 on both axes) for the given orientation. */
export function squareCenter(sq: string, orientation: "w" | "b"): Pt {
  const f = FILES.indexOf(sq[0]);
  const rk = parseInt(sq[1], 10);
  return { x: (orientation === "w" ? f : 7 - f) + 0.5, y: (orientation === "w" ? 8 - rk : rk - 1) + 0.5 };
}

/** Colour from modifier keys, like Chess.com: Shift = red, Ctrl/Cmd = blue, Alt = yellow, none = the selected colour. */
export function colorFromModifiers(e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }, base: AnnColor): AnnColor {
  if (e.shiftKey) return "red";
  if (e.ctrlKey || e.metaKey) return "blue";
  if (e.altKey) return "yellow";
  return base;
}

/** Drawing the same arrow again removes it (same colour) or recolours it (different colour). */
export function toggleArrow(ann: Annotations, arrow: AnnArrow): Annotations {
  const i = ann.arrows.findIndex((a) => a.from === arrow.from && a.to === arrow.to);
  if (i < 0) return { ...ann, arrows: [...ann.arrows, arrow] };
  if (ann.arrows[i].color === arrow.color) return { ...ann, arrows: ann.arrows.filter((_, j) => j !== i) };
  return { ...ann, arrows: ann.arrows.map((a, j) => (j === i ? arrow : a)) };
}

/** Highlighting a highlighted square again removes it (same colour) or recolours it. */
export function toggleSquare(ann: Annotations, square: string, color: AnnColor): Annotations {
  const i = ann.squares.findIndex((s) => s.square === square);
  if (i < 0) return { ...ann, squares: [...ann.squares, { square, color }] };
  if (ann.squares[i].color === color) return { ...ann, squares: ann.squares.filter((_, j) => j !== i) };
  return { ...ann, squares: ann.squares.map((s, j) => (j === i ? { square, color } : s)) };
}

export function removeArrowAt(ann: Annotations, index: number): Annotations {
  return { ...ann, arrows: ann.arrows.filter((_, j) => j !== index) };
}

const isKnightStep = (a: Pt, b: Pt) => {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  return (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
};

const HEAD_LEN = 0.48;
const HEAD_HALF = 0.32;
export const SHAFT_WIDTH = 0.24;

export interface ArrowGeometry {
  /** Polyline of the shaft (ends at the base of the arrow head). */
  shaft: Pt[];
  /** Triangle of the arrow head. */
  head: [Pt, Pt, Pt];
  /** Full centre line from the origin square to the tip (used for hit testing). */
  path: Pt[];
}

/** Straight arrow, or an L-shaped one for knight moves (like Chess.com). Coordinates are in board units. */
export function arrowGeometry(from: string, to: string, orientation: "w" | "b"): ArrowGeometry {
  const a = squareCenter(from, orientation);
  const b = squareCenter(to, orientation);
  const path: Pt[] = isKnightStep(a, b) ? [a, Math.abs(b.y - a.y) === 2 ? { x: a.x, y: b.y } : { x: b.x, y: a.y }, b] : [a, b];
  const tip = path[path.length - 1];
  const prev = path[path.length - 2];
  const len = Math.hypot(tip.x - prev.x, tip.y - prev.y) || 1;
  const ux = (tip.x - prev.x) / len;
  const uy = (tip.y - prev.y) / len;
  const base = { x: tip.x - ux * HEAD_LEN, y: tip.y - uy * HEAD_LEN };
  return {
    path,
    shaft: [...path.slice(0, -1), base],
    head: [tip, { x: base.x - uy * HEAD_HALF, y: base.y + ux * HEAD_HALF }, { x: base.x + uy * HEAD_HALF, y: base.y - ux * HEAD_HALF }],
  };
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Index of the arrow under a point (board units), or -1. A click on an arrow's origin square never counts,
 * so the origin square can still be highlighted.
 */
export function hitTestArrow(arrows: AnnArrow[], pt: Pt, orientation: "w" | "b"): number {
  let best = -1;
  let bestD = Infinity;
  arrows.forEach((arrow, i) => {
    const origin = squareCenter(arrow.from, orientation);
    if (Math.abs(pt.x - origin.x) <= 0.5 && Math.abs(pt.y - origin.y) <= 0.5) return;
    const { path, head } = arrowGeometry(arrow.from, arrow.to, orientation);
    let d = Infinity;
    for (let k = 0; k < path.length - 1; k++) d = Math.min(d, distToSegment(pt, path[k], path[k + 1]) - SHAFT_WIDTH / 2);
    // the head is wider than the shaft
    d = Math.min(d, distToSegment(pt, head[0], { x: (head[1].x + head[2].x) / 2, y: (head[1].y + head[2].y) / 2 }) - HEAD_HALF * 0.6);
    if (d <= 0.06 && d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}
