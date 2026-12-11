"use client";

import { useEffect, useRef } from "react";
import type { MoveRecord } from "@/lib/chess-utils";
import { CLASS_META, type Classification } from "@/lib/review";

export function MoveList({
  records,
  current,
  onSelect,
  classes,
}: {
  records: MoveRecord[];
  /** number of half-moves applied (0 = start) */
  current: number;
  onSelect: (ply: number) => void;
  classes?: (Classification | undefined)[];
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const active = activeRef.current;
    if (!list || !active) return;
    const bounds = list.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop -= bounds.top - item.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [current, records.length]);

  const rows: { n: number; w?: number; b?: number }[] = [];
  records.forEach((_, i) => {
    if (i % 2 === 0) rows.push({ n: i / 2 + 1, w: i });
    else rows[rows.length - 1].b = i;
  });

  const cell = (i: number | undefined) => {
    if (i === undefined) return <span />;
    const cls = classes?.[i];
    const meta = cls ? CLASS_META[cls] : null;
    const isActive = current === i + 1;
    return (
      <button
        ref={isActive ? activeRef : undefined}
        onClick={() => onSelect(i + 1)}
        className={`flex items-center gap-1.5 rounded px-2 py-1 text-left text-sm font-semibold transition-colors ${
          isActive ? "bg-accent/25 text-fg ring-1 ring-accent" : "hover:bg-panel2"
        }`}
      >
        {meta && (
          <span className="inline-grid h-4 min-w-4 place-items-center rounded-full px-0.5 text-[9px] font-extrabold text-white" style={{ background: meta.color }} title={meta.label}>
            {meta.symbol}
          </span>
        )}
        <span style={meta && ["blunder", "mistake", "inaccuracy", "miss", "brilliant", "great"].includes(cls!) ? { color: meta.color } : undefined}>{records[i].san}</span>
      </button>
    );
  };

  return (
    <div ref={listRef} className="max-h-64 overflow-y-auto pr-1 lg:max-h-none lg:flex-1" role="list" aria-label="Move list">
      {rows.length === 0 && <p className="px-2 py-4 text-center text-sm text-muted">No moves yet.</p>}
      <div className="grid grid-cols-[2rem_1fr_1fr] items-center gap-y-0.5">
        {rows.map((r) => (
          <div key={r.n} className="contents">
            <span className="px-1 text-xs font-semibold text-muted">{r.n}.</span>
            {cell(r.w)}
            {cell(r.b)}
          </div>
        ))}
      </div>
    </div>
  );
}
