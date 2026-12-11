"use client";

import type { Color } from "@/lib/chess-utils";
import { barLabel, winChance, type Score } from "@/lib/engine";

/**
 * Vertical evaluation bar. Fill height uses Stockfish's evaluation converted to winning chances
 * (so +1.5 ≈ 61%, mate = 100%). It always shows White's perspective: white fill vs black background.
 */
export function EvalBar({ score, orientation = "w", loading = false }: { score: Score | null; orientation?: Color; loading?: boolean }) {
  const whitePct = score ? winChance(score) : 50;
  const whiteAhead = score ? (score.mate !== undefined ? (score.mate === 0 ? (score.cp ?? 0) > 0 : score.mate > 0) : (score.cp ?? 0) >= 0) : true;
  const label = score ? barLabel(score) : "…";
  const flipped = orientation === "b";
  return (
    <div
      className="relative w-6 shrink-0 self-stretch overflow-hidden rounded-md border border-line sm:w-8"
      style={{ background: "#403d39" }}
      role="meter"
      aria-label="Evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePct)}
      aria-valuetext={score ? (whiteAhead ? "White" : "Black") + " " + label : "Evaluating"}
    >
      <div
        className="absolute inset-x-0 bg-white transition-[height] duration-700 ease-out"
        style={{ height: `${whitePct}%`, [flipped ? "top" : "bottom"]: 0 }}
      />
      <div className="absolute left-1/2 top-1/2 h-px w-full -translate-x-1/2 bg-gray-400/60" />
      <span
        className={`absolute inset-x-0 text-center text-[10px] font-bold leading-none sm:text-xs ${whiteAhead ? "text-gray-800" : "text-gray-100"}`}
        style={{ [whiteAhead !== flipped ? "bottom" : "top"]: 4 }}
      >
        {label}
      </span>
      {loading && <div className="absolute inset-0 animate-pulse bg-white/5" />}
    </div>
  );
}
