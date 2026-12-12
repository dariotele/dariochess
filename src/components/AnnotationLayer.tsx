"use client";

import { ANN_COLORS, ANN_COLOR_ORDER, SHAFT_WIDTH, annotationCount, arrowGeometry, squareCenter, type AnnArrow, type AnnColor, type Annotations } from "@/lib/annotations";

const pts = (p: { x: number; y: number }[]) => p.map((q) => `${q.x},${q.y}`).join(" ");

/**
 * SVG overlay drawn on top of the pieces. It uses a 0..8 viewBox, so it always stays aligned with the squares
 * whatever size the board has. It never captures pointer events - the board underneath keeps handling them.
 */
export function AnnotationLayer({ annotations, preview, orientation, arrowSize = 100 }: { annotations: Annotations; preview: AnnArrow | null; orientation: "w" | "b"; arrowSize?: number }) {
  const arrow = (a: AnnArrow, key: string, opacity: number) => {
    const g = arrowGeometry(a.from, a.to, orientation);
    const from = squareCenter(a.from, orientation);
    const to = squareCenter(a.to, orientation);
    const cx = (from.x + to.x) / 2;
    const cy = (from.y + to.y) / 2;
    const scale = arrowSize / 100;
    const hex = ANN_COLORS[a.color].hex;
    return (
      <g key={key} opacity={opacity} data-annotation="arrow" transform={`translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})`}>
        <polyline points={pts(g.shaft)} fill="none" stroke={hex} strokeWidth={SHAFT_WIDTH * 1.12} strokeLinejoin="round" strokeLinecap="round" />
        <polygon points={pts(g.head)} fill={hex} strokeLinejoin="round" />
      </g>
    );
  };
  return (
    <svg className="pointer-events-none absolute inset-0 z-[25] h-full w-full" viewBox="0 0 8 8" aria-hidden="true" data-testid="annotation-layer">
      {annotations.squares.map((s) => {
        const c = squareCenter(s.square, orientation);
        const hex = ANN_COLORS[s.color].hex;
        return (
          <g key={s.square} data-annotation="square" data-ann-square={s.square} data-color={s.color}>
            <rect x={c.x - 0.5} y={c.y - 0.5} width={1} height={1} fill={hex} fillOpacity={0.48} />
            <rect x={c.x - 0.46} y={c.y - 0.46} width={0.92} height={0.92} fill="none" stroke={hex} strokeOpacity={0.95} strokeWidth={0.07} />
          </g>
        );
      })}
      {annotations.arrows.map((a) => arrow(a, `${a.from}${a.to}`, 0.9))}
      {preview && preview.from !== preview.to && arrow(preview, "preview", 0.6)}
    </svg>
  );
}

/** Colour picker + "clear all" for the board annotations. Big enough to tap on phones. */
export function AnnotationToolbar({
  color,
  onColor,
  annotations,
  onClear,
}: {
  color: AnnColor;
  onColor: (c: AnnColor) => void;
  annotations: Annotations;
  onClear: () => void;
}) {
  const count = annotationCount(annotations);
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-xs text-muted" data-testid="annotation-toolbar">
      <div className="flex items-center gap-1.5">
        <span className="hidden font-semibold sm:inline" title="Right-click and drag to draw an arrow, right-click a square to highlight it. On touch screens: long-press, then drag.">
          Draw
        </span>
        {ANN_COLOR_ORDER.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`${ANN_COLORS[c].label} annotations`}
            aria-pressed={color === c}
            title={`${ANN_COLORS[c].label} (${c === "green" ? "right-click" : c === "red" ? "Shift + right-click" : c === "blue" ? "Ctrl + right-click" : "Alt + right-click"})`}
            onClick={() => onColor(c)}
            className={`grid h-7 w-7 place-items-center rounded-full border-2 transition ${color === c ? "border-current text-fg" : "border-transparent"}`}
          >
            <span className="block h-4 w-4 rounded-full" style={{ background: ANN_COLORS[c].hex }} />
          </button>
        ))}
      </div>
      <span className="hidden truncate text-[11px] md:inline">Right-click / long-press &amp; drag to draw</span>
      <button
        type="button"
        onClick={onClear}
        disabled={count === 0}
        aria-label="Clear all annotations"
        className="rounded-md px-2.5 py-1 font-semibold hover:bg-panel2 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
      >
        Clear{count > 0 ? ` (${count})` : ""}
      </button>
    </div>
  );
}
