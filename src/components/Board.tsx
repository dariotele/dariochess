"use client";

import { Chess, type Move } from "chess.js";
import { useCallback, useMemo, useRef, useState } from "react";
import type { Color } from "@/lib/chess-utils";
import { BOARD_THEMES, useSettings } from "@/lib/settings";

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

export interface BoardBadge {
  square: string;
  color: string;
  symbol: string;
}

interface Props {
  fen: string;
  orientation: Color;
  /** Which side the user may move. */
  movable: Color | "both" | null;
  lastMove?: { from: string; to: string } | null;
  onMove?: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => void;
  arrows?: BoardArrow[];
  badge?: BoardBadge | null;
  /** Slide the piece that just moved. */
  animate?: boolean;
}

const FILES = "abcdefgh";

function parseFen(fen: string): Record<string, string> {
  const out: Record<string, string> = {};
  fen
    .split(" ")[0]
    .split("/")
    .forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += parseInt(ch, 10);
        else {
          out[FILES[f] + (8 - r)] = ch; // uppercase = white
          f++;
        }
      }
    });
  return out;
}

const pieceFile = (ch: string) => `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toUpperCase()}`;

export function Board({ fen, orientation, movable, lastMove, onMove, arrows, badge, animate = true }: Props) {
  const { settings } = useSettings();
  const theme = BOARD_THEMES[settings.boardTheme];
  const boardRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; active: boolean; sx: number; sy: number; wasSelected: boolean } | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string; color: Color } | null>(null);
  const [selFen, setSelFen] = useState(fen);

  // Reset transient UI state when the position changes (render-phase state adjustment)
  if (selFen !== fen) {
    setSelFen(fen);
    setSelected(null);
    setPromo(null);
    setDrag(null);
  }

  const pieces = useMemo(() => parseFen(fen), [fen]);
  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);
  const turn = chess?.turn() ?? "w";
  const canMoveNow = !!chess && !!movable && (movable === "both" || movable === turn);

  const legal = useMemo(() => {
    const map = new Map<string, Move[]>();
    if (!chess || !canMoveNow) return map;
    for (const m of chess.moves({ verbose: true })) {
      const arr = map.get(m.from) ?? [];
      arr.push(m);
      map.set(m.from, arr);
    }
    return map;
  }, [chess, canMoveNow]);

  const checkSquare = useMemo(() => {
    if (!chess || !chess.inCheck()) return null;
    const king = turn === "w" ? "K" : "k";
    return Object.entries(pieces).find(([, p]) => p === king)?.[0] ?? null;
  }, [chess, pieces, turn]);

  const squareAt = useCallback(
    (clientX: number, clientY: number): string | null => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
      const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
      if (col < 0 || col > 7 || row < 0 || row > 7) return null;
      const file = orientation === "w" ? col : 7 - col;
      const rank = orientation === "w" ? 8 - row : row + 1;
      return FILES[file] + rank;
    },
    [orientation],
  );

  const attempt = useCallback(
    (from: string, to: string) => {
      const options = (legal.get(from) ?? []).filter((m) => m.to === to);
      if (options.length === 0) return false;
      if (options.some((m) => m.promotion)) {
        setPromo({ from, to, color: turn });
        setSelected(null);
        return true;
      }
      setSelected(null);
      onMove?.(from, to);
      return true;
    },
    [legal, onMove, turn],
  );

  const ownPiece = (sq: string) => {
    const p = pieces[sq];
    if (!p || !canMoveNow) return false;
    const c: Color = p === p.toUpperCase() ? "w" : "b";
    return c === turn && (movable === "both" || movable === c);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (promo || e.button > 0) return;
    const sq = squareAt(e.clientX, e.clientY);
    if (!sq) return;
    if (selected && selected !== sq && (legal.get(selected) ?? []).some((m) => m.to === sq)) {
      attempt(selected, sq);
      return;
    }
    if (ownPiece(sq)) {
      setDrag({ from: sq, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, active: false, wasSelected: selected === sq });
      setSelected(sq);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else {
      setSelected(null);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, active: drag.active || moved });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (d.active) {
      const to = squareAt(e.clientX, e.clientY);
      if (to && to !== d.from) {
        if (!attempt(d.from, to)) setSelected(d.from);
      } else setSelected(d.from);
    } else if (d.wasSelected) {
      setSelected(null);
    }
  };

  const targets = useMemo(() => {
    const s = new Map<string, boolean>();
    if (selected && settings.highlightMoves) for (const m of legal.get(selected) ?? []) s.set(m.to, !!m.captured || m.flags.includes("e"));
    return s;
  }, [selected, legal, settings.highlightMoves]);

  const cells = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const file = orientation === "w" ? c : 7 - c;
      const rank = orientation === "w" ? 8 - r : r + 1;
      const sq = FILES[file] + rank;
      const isLight = (file + rank) % 2 === 1;
      const piece = pieces[sq];
      const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
      const isSel = selected === sq;
      const target = targets.get(sq);
      const hiddenByDrag = drag?.active && drag.from === sq;
      let slide: React.CSSProperties | undefined;
      let slideClass = "";
      if (animate && settings.animations && lastMove && lastMove.to === sq && piece) {
        const ff = FILES.indexOf(lastMove.from[0]);
        const fr = parseInt(lastMove.from[1], 10);
        const dx = (orientation === "w" ? ff - file : file - ff) * 100;
        const dy = (orientation === "w" ? rank - fr : fr - rank) * 100;
        slide = { "--dx": `${dx}%`, "--dy": `${dy}%` } as React.CSSProperties;
        slideClass = "piece-slide";
      }
      cells.push(
        <div key={sq} className="relative" style={{ backgroundColor: isLight ? theme.light : theme.dark }} data-square={sq}>
          {isLast && <div className="absolute inset-0" style={{ background: "rgba(255, 214, 0, 0.38)" }} />}
          {isSel && <div className="absolute inset-0" style={{ background: "rgba(255, 214, 0, 0.5)" }} />}
          {checkSquare === sq && (
            <div className="absolute inset-0" style={{ background: "radial-gradient(circle, rgba(255,0,0,0.85) 0%, rgba(231,0,0,0.5) 40%, rgba(169,0,0,0) 72%)" }} />
          )}
          {piece && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={slideClass ? `s-${fen}` : "p"}
              src={`/pieces/${settings.pieceSet}/${pieceFile(piece)}.svg`}
              alt=""
              draggable={false}
              className={`absolute inset-0 h-full w-full select-none ${slideClass}`}
              style={{ ...slide, opacity: hiddenByDrag ? 0.3 : 1, pointerEvents: "none" }}
            />
          )}
          {target !== undefined &&
            (target ? (
              <div className="absolute inset-0 rounded-full border-[5px]" style={{ borderColor: "rgba(0,0,0,0.22)", margin: "2%" }} />
            ) : (
              <div className="absolute left-1/2 top-1/2 h-[30%] w-[30%] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: "rgba(0,0,0,0.22)" }} />
            ))}
          {settings.coordinates && c === 0 && (
            <span className="pointer-events-none absolute left-[3%] top-[2%] text-[clamp(8px,1.7vw,13px)] font-bold leading-none" style={{ color: isLight ? theme.dark : theme.light }}>
              {rank}
            </span>
          )}
          {settings.coordinates && r === 7 && (
            <span className="pointer-events-none absolute bottom-[2%] right-[4%] text-[clamp(8px,1.7vw,13px)] font-bold leading-none" style={{ color: isLight ? theme.dark : theme.light }}>
              {FILES[file]}
            </span>
          )}
          {badge && badge.square === sq && (
            <span
              className="pointer-events-none absolute -right-[6%] -top-[6%] z-10 grid h-[38%] w-[38%] place-items-center rounded-full border-2 border-white text-[clamp(7px,1.5vw,12px)] font-extrabold text-white shadow"
              style={{ background: badge.color }}
            >
              {badge.symbol}
            </span>
          )}
        </div>,
      );
    }
  }

  const toXY = (sq: string) => {
    const f = FILES.indexOf(sq[0]);
    const rk = parseInt(sq[1], 10);
    return { x: (orientation === "w" ? f : 7 - f) + 0.5, y: (orientation === "w" ? 8 - rk : rk - 1) + 0.5 };
  };

  const promoColumn = promo ? (orientation === "w" ? FILES.indexOf(promo.to[0]) : 7 - FILES.indexOf(promo.to[0])) : 0;
  const promoFromTop = promo ? (orientation === "w" ? promo.to[1] === "8" : promo.to[1] === "1") : true;

  return (
    <div className="relative w-full select-none">
      <div
        ref={boardRef}
        className="relative grid aspect-square w-full touch-none grid-cols-8 grid-rows-8 overflow-hidden rounded-md shadow-xl"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
        style={{ cursor: drag?.active ? "grabbing" : "default" }}
      >
        {cells}
        {arrows && arrows.length > 0 && (
          <svg className="pointer-events-none absolute inset-0 z-20 h-full w-full" viewBox="0 0 8 8">
            <defs>
              {arrows.map((a, i) => (
                <marker key={i} id={`ah-${i}`} markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto">
                  <path d="M0,0 L4,2 L0,4 z" fill={a.color ?? "#81b64c"} />
                </marker>
              ))}
            </defs>
            {arrows.map((a, i) => {
              const p = toXY(a.from);
              const q = toXY(a.to);
              const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
              const ex = q.x - ((q.x - p.x) / len) * 0.25;
              const ey = q.y - ((q.y - p.y) / len) * 0.25;
              return (
                <line key={i} x1={p.x} y1={p.y} x2={ex} y2={ey} stroke={a.color ?? "#81b64c"} strokeWidth="0.17" strokeLinecap="round" opacity="0.85" markerEnd={`url(#ah-${i})`} />
              );
            })}
          </svg>
        )}
        {promo && (
          <div className="absolute inset-0 z-30 bg-black/40" onClick={() => setPromo(null)}>
            <div
              className="pop absolute flex w-[12.5%] flex-col overflow-hidden rounded-md bg-white shadow-2xl"
              style={{ left: `${promoColumn * 12.5}%`, [promoFromTop ? "top" : "bottom"]: 0, flexDirection: promoFromTop ? "column" : "column-reverse" }}
              onClick={(e) => e.stopPropagation()}
            >
              {(["q", "n", "r", "b"] as const).map((p) => (
                <button
                  key={p}
                  aria-label={`Promote to ${p}`}
                  className="aspect-square w-full bg-white hover:bg-orange-200"
                  onClick={() => {
                    const { from, to } = promo;
                    setPromo(null);
                    onMove?.(from, to, p);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/pieces/${settings.pieceSet}/${promo.color}${p.toUpperCase()}.svg`} alt="" className="h-full w-full" draggable={false} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {drag?.active && pieces[drag.from] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/pieces/${settings.pieceSet}/${pieceFile(pieces[drag.from])}.svg`}
          alt=""
          draggable={false}
          className="pointer-events-none fixed z-50"
          style={{
            width: (boardRef.current?.getBoundingClientRect().width ?? 400) / 8,
            height: (boardRef.current?.getBoundingClientRect().width ?? 400) / 8,
            left: drag.x,
            top: drag.y,
            transform: "translate(-50%, -60%) scale(1.15)",
          }}
        />
      )}
    </div>
  );
}
