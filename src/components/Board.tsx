"use client";

import { Chess } from "chess.js";
import { premoveTargets, type PremoveTarget } from "@/lib/premove";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnnotationLayer, AnnotationToolbar } from "@/components/AnnotationLayer";
import {
  DEFAULT_ANN_COLOR,
  EMPTY_ANNOTATIONS,
  annotationColorsFromModifiers,
  hitTestArrow,
  removeArrowAt,
  toggleArrow,
  toggleSquare,
  type AnnArrow,
  type AnnColor,
  type Annotations,
} from "@/lib/annotations";
import type { Color } from "@/lib/chess-utils";
import { BOARD_THEMES, PIECE_SET_FILTERS, PIECE_COLOR_FILTERS, pieceAssetPath, useSettings } from "@/lib/settings";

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
  /** Rotate black pieces toward the player seated opposite the screen. */
  faceBlackPieces?: boolean;
  /** Which side the user may move. */
  movable: Color | "both" | null;
  /** Online-only local queue while the opponent is thinking. */
  premoveColor?: Color | null;
  queuedPremove?: { from: string; to: string } | null;
  onPremove?: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => void;
  lastMove?: { from: string; to: string } | null;
  onMove?: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => void;
  onIllegalMove?: () => void;
  arrows?: BoardArrow[];
  badge?: BoardBadge | null;
  /** Slide the piece that just moved. */
  animate?: boolean;
  /** Enable user-drawn arrows / square highlights (right-click drag, or long-press + drag on touch). Default: on. */
  annotations?: boolean;
}

/** How long a finger must stay down before a touch starts drawing an annotation instead of moving a piece. */
const LONG_PRESS_MS = 350;
/** Finger travel (px) before the press counts as a piece drag / scroll rather than a long-press. */
const LONG_PRESS_SLOP = 8;

interface Draw {
  from: string;
  to: string;
  color: AnnColor;
  squareColor: AnnColor;
  pointerId: number;
}
interface Pending {
  pointerId: number;
  sq: string;
  sx: number;
  sy: number;
  color: AnnColor;
  squareColor: AnnColor;
  prevSelected: string | null;
  timer: ReturnType<typeof setTimeout>;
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

export function Board({ fen, orientation, faceBlackPieces = false, movable, premoveColor, queuedPremove, onPremove, lastMove, onMove, onIllegalMove, arrows, badge, animate = true, annotations: annotate = true }: Props) {
  const { settings } = useSettings();
  const theme = settings.highContrast
    ? BOARD_THEMES.highContrast
    : settings.boardTheme === "custom"
      ? settings.boardColors
      : BOARD_THEMES[settings.boardTheme];
  const boardRef = useRef<HTMLDivElement>(null);
  const [boardPixelSize, setBoardPixelSize] = useState(400);
  const [selected, setSelected] = useState<string | null>(null);
  const [keyboardSquare, setKeyboardSquare] = useState("e2");
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; active: boolean; sx: number; sy: number; wasSelected: boolean } | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string; color: Color } | null>(null);
  const [confirmMove, setConfirmMove] = useState<{ from: string; to: string; promotion?: "q" | "r" | "b" | "n"; isPremove: boolean } | null>(null);
  const [selFen, setSelFen] = useState(fen);
  // User annotations (purely visual - never part of the chess position)
  const [ann, setAnn] = useState<Annotations>(EMPTY_ANNOTATIONS);
  const [penColor, setPenColor] = useState<AnnColor>(DEFAULT_ANN_COLOR);
  const [draw, setDraw] = useState<Draw | null>(null);
  const pending = useRef<Pending | null>(null);

  // Reset transient UI state when the position changes (render-phase state adjustment)
  if (selFen !== fen) {
    setSelFen(fen);
    setSelected(null);
    setPromo(null);
    setConfirmMove(null);
    setDrag(null);
    // annotations live until cleared or the position changes
    setAnn(EMPTY_ANNOTATIONS);
    setDraw(null);
  }

  const cancelPending = useCallback(() => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
  }, []);
  useEffect(() => cancelPending, [cancelPending]);
  // position changed while a long-press was still arming
  useEffect(() => {
    cancelPending();
  }, [fen, cancelPending]);

  const pieces = useMemo(() => parseFen(fen), [fen]);
  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);
  const turn = chess?.turn() ?? "w";
  const isPremove = !!premoveColor && premoveColor !== turn && !!onPremove;
  const canMoveNow = !!chess && !promo && !confirmMove && (isPremove || (!!movable && (movable === "both" || movable === turn)));

  const legal = useMemo(() => {
    if (isPremove && premoveColor && canMoveNow) return premoveTargets(pieces, premoveColor);
    const map = new Map<string, PremoveTarget[]>();
    if (!chess || !canMoveNow) return map;
    for (const m of chess.moves({ verbose: true })) {
      const arr = map.get(m.from) ?? [];
      arr.push(m);
      map.set(m.from, arr);
    }
    return map;
  }, [chess, canMoveNow, isPremove, premoveColor, pieces]);

  const checkSquare = useMemo(() => {
    if (!settings.checkHighlight || !chess || !chess.inCheck()) return null;
    const king = turn === "w" ? "K" : "k";
    return Object.entries(pieces).find(([, p]) => p === king)?.[0] ?? null;
  }, [chess, pieces, settings.checkHighlight, turn]);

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

  const requestMove = useCallback(
    (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
      setSelected(null);
      if (settings.moveConfirmation) setConfirmMove({ from, to, promotion, isPremove });
      else if (isPremove) onPremove?.(from, to, promotion);
      else onMove?.(from, to, promotion);
    },
    [onMove, onPremove, isPremove, settings.moveConfirmation],
  );

  const attempt = useCallback(
    (from: string, to: string) => {
      const options = (legal.get(from) ?? []).filter((m) => m.to === to);
      if (options.length === 0) {
        onIllegalMove?.();
        return false;
      }
      if (options.some((m) => m.promotion)) {
        if (settings.autoPromotion !== "ask") {
          const promotion = settings.autoPromotion === "queen" ? "q" : settings.autoPromotion === "rook" ? "r" : settings.autoPromotion === "bishop" ? "b" : "n";
          requestMove(from, to, promotion);
        } else {
          setPromo({ from, to, color: isPremove ? premoveColor! : turn });
          setSelected(null);
        }
        return true;
      }
      requestMove(from, to);
      return true;
    },
    [legal, onIllegalMove, requestMove, settings.autoPromotion, turn, isPremove, premoveColor],
  );

  const ownPiece = (sq: string) => {
    const p = pieces[sq];
    if (!p || !canMoveNow) return false;
    const c: Color = p === p.toUpperCase() ? "w" : "b";
    return isPremove ? c === premoveColor : c === turn && (movable === "both" || movable === c);
  };

  /** Pointer position in board units (0..8) in display orientation. */
  const boardPoint = (clientX: number, clientY: number) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || !rect.width) return null;
    return { x: ((clientX - rect.left) / rect.width) * 8, y: ((clientY - rect.top) / rect.height) * 8 };
  };

  const startDraw = (e: React.PointerEvent, sq: string, color: AnnColor, squareColor: AnnColor) => {
    setDraw({ from: sq, to: sq, color, squareColor, pointerId: e.pointerId });
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
  };

  const finishDraw = (d: Draw, clientX: number, clientY: number) => {
    const to = squareAt(clientX, clientY) ?? d.to;
    if (to !== d.from) {
      setAnn((a) => toggleArrow(a, { from: d.from, to, color: d.color } as AnnArrow));
      return;
    }
    // No drag: a click on an existing arrow removes it, otherwise the square is highlighted.
    const pt = boardPoint(clientX, clientY);
    const hit = pt ? hitTestArrow(ann.arrows, pt, orientation) : -1;
    if (hit >= 0) setAnn((a) => removeArrowAt(a, hit));
    else setAnn((a) => toggleSquare(a, d.from, d.squareColor));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (promo || confirmMove) return;
    const boardWidth = boardRef.current?.getBoundingClientRect().width;
    if (boardWidth) setBoardPixelSize(boardWidth);
    // Right mouse button: annotations (never moves pieces)
    if (annotate && e.pointerType === "mouse" && e.button === 2) {
      if (drag || draw) return;
      const sq = squareAt(e.clientX, e.clientY);
      if (sq) {
        const colors = annotationColorsFromModifiers(e, penColor, settings.annotationStyle);
        startDraw(e, sq, colors.arrow, colors.square);
      }
      return;
    }
    if (e.button > 0 || draw) return;
    // A normal mouse click clears drawings without consuming the move/select gesture.
    const clearing = annotate && e.pointerType === "mouse" && (ann.arrows.length > 0 || ann.squares.length > 0);
    if (clearing) setAnn(EMPTY_ANNOTATIONS);
    const sq = squareAt(e.clientX, e.clientY);
    if (!sq) return;
    if (selected && selected !== sq) {
      const isLegalTarget = (legal.get(selected) ?? []).some((m) => m.to === sq);
      if (isLegalTarget) {
        attempt(selected, sq);
        return;
      }
      if (!ownPiece(sq) && !(clearing && !pieces[sq])) onIllegalMove?.();
    }
    const prevSelected = selected;
    if (ownPiece(sq)) {
      setDrag({ from: sq, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, active: false, wasSelected: selected === sq });
      setSelected(sq);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else {
      setSelected(null);
    }
    // Touch / pen: a long-press turns the gesture into an annotation, a quick tap or drag still moves pieces.
    if (annotate && e.pointerType !== "mouse") {
      cancelPending();
      const pointerId = e.pointerId;
      const colors = annotationColorsFromModifiers(e, penColor, settings.annotationStyle);
      const target = e.currentTarget as HTMLElement;
      pending.current = {
        pointerId,
        sq,
        sx: e.clientX,
        sy: e.clientY,
        color: colors.arrow,
        squareColor: colors.square,
        prevSelected,
        timer: setTimeout(() => {
          const p = pending.current;
          pending.current = null;
          if (!p) return;
          setDrag(null);
          setSelected(p.prevSelected);
          setDraw({ from: p.sq, to: p.sq, color: p.color, squareColor: p.squareColor, pointerId: p.pointerId });
          try {
            target.setPointerCapture(p.pointerId);
          } catch {
            /* pointer already gone */
          }
          if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(12);
        }, LONG_PRESS_MS),
      };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = pending.current;
    if (p && p.pointerId === e.pointerId && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > LONG_PRESS_SLOP) cancelPending();
    if (draw) {
      if (e.pointerId !== draw.pointerId) return;
      const sq = squareAt(e.clientX, e.clientY);
      if (sq && sq !== draw.to) setDraw({ ...draw, to: sq });
      return;
    }
    if (!drag) return;
    const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, active: drag.active || moved });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    cancelPending();
    if (draw) {
      if (e.pointerId !== draw.pointerId) return;
      const d = draw;
      setDraw(null);
      finishDraw(d, e.clientX, e.clientY);
      return;
    }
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

  const onPointerCancel = () => {
    cancelPending();
    setDraw(null);
    setDrag(null);
  };

  const onBoardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      setSelected(null);
      setPromo(null);
      setConfirmMove(null);
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      const file = FILES.indexOf(keyboardSquare[0]);
      const rank = Number(keyboardSquare[1]);
      let col = orientation === "w" ? file : 7 - file;
      let row = orientation === "w" ? 8 - rank : rank - 1;
      if (event.key === "ArrowLeft") col--;
      if (event.key === "ArrowRight") col++;
      if (event.key === "ArrowUp") row--;
      if (event.key === "ArrowDown") row++;
      if (col >= 0 && col < 8 && row >= 0 && row < 8) {
        const nextFile = orientation === "w" ? col : 7 - col;
        const nextRank = orientation === "w" ? 8 - row : row + 1;
        setKeyboardSquare(FILES[nextFile] + nextRank);
      }
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (selected && (legal.get(selected) ?? []).some((m) => m.to === keyboardSquare)) attempt(selected, keyboardSquare);
      else if (ownPiece(keyboardSquare)) setSelected(keyboardSquare);
      else setSelected(null);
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
      const isLast = settings.lastMoveHighlight && lastMove && (lastMove.from === sq || lastMove.to === sq);
      const isSel = settings.selectedHighlight && selected === sq;
      const isQueued = queuedPremove && (queuedPremove.from === sq || queuedPremove.to === sq);
      const target = targets.get(sq);
      const hiddenByDrag = drag?.active && drag.from === sq;
      let slide: React.CSSProperties | undefined;
      let slideClass = "";
      if (animate && settings.animations && !settings.reducedMotion && lastMove && lastMove.to === sq && piece) {
        const ff = FILES.indexOf(lastMove.from[0]);
        const fr = parseInt(lastMove.from[1], 10);
        const dx = (orientation === "w" ? ff - file : file - ff) * 100;
        const dy = (orientation === "w" ? rank - fr : fr - rank) * 100;
        slide = { "--dx": `${dx}%`, "--dy": `${dy}%`, "--animation-speed": `${settings.animationSpeed}ms` } as React.CSSProperties;
        slideClass = "piece-slide";
      }
      const squareName = piece
        ? `${sq}, ${piece === piece.toUpperCase() ? "white" : "black"} ${({ p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" } as Record<string, string>)[piece.toLowerCase()]}`
        : `${sq}, empty`;
      const indicatorColor = settings.clearIndicators || settings.highContrast ? "#116329" : "rgba(0,0,0,.32)";
      const targetStyle: React.CSSProperties | undefined = target === undefined
        ? undefined
        : target || settings.legalMoveStyle === "rings"
          ? { border: `${target ? 5 : 3}px solid ${indicatorColor}`, boxSizing: "border-box", left: target ? "8%" : "30%", top: target ? "8%" : "30%", width: target ? "84%" : "40%", height: target ? "84%" : "40%", borderRadius: "9999px" }
          : settings.legalMoveStyle === "glow"
            ? { background: "rgba(31,130,68,.5)", boxShadow: "0 0 0 4px rgba(31,130,68,.25)", borderRadius: "9999px", width: "32%", height: "32%", left: "34%", top: "34%" }
            : { background: indicatorColor, borderRadius: "9999px", width: "30%", height: "30%", left: "35%", top: "35%" };
      cells.push(
        <div
          key={sq}
          role="gridcell"
          aria-label={squareName}
          aria-selected={isSel}
          className="relative"
          style={{ backgroundColor: isLight ? theme.light : theme.dark, cursor: piece ? "grab" : "default" }}
          data-square={sq}
        >
          {isLast && <div className="absolute inset-0" style={{ background: settings.highContrast ? "rgba(255,220,0,.72)" : "rgba(255, 214, 0, 0.38)" }} />}
          {isQueued && <div className="pointer-events-none absolute inset-0" data-premove-square={sq} style={{ background: "rgba(70, 145, 245, .48)" }} />}
          {isSel && <div className="absolute inset-0" style={{ background: settings.highContrast ? "rgba(0,255,125,.58)" : "rgba(255, 214, 0, 0.5)" }} />}
          {checkSquare === sq && (
            <div className="absolute inset-0" style={{ background: "radial-gradient(circle, rgba(255,0,0,0.85) 0%, rgba(231,0,0,0.5) 40%, rgba(169,0,0,0) 72%)" }} />
          )}
          {piece && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={slideClass ? `s-${fen}` : "p"}
              src={pieceAssetPath(settings.pieceSet, piece === piece.toUpperCase() ? "w" : "b", piece)}
              alt=""
              draggable={false}
              className={`absolute inset-0 h-full w-full select-none ${slideClass}`}
              style={{ ...slide, opacity: hiddenByDrag ? 0.3 : 1, pointerEvents: "none", filter: `${PIECE_SET_FILTERS[settings.pieceSet]} ${PIECE_COLOR_FILTERS[settings.pieceColorTheme][piece === piece.toUpperCase() ? "w" : "b"]}`, rotate: faceBlackPieces && piece === piece.toLowerCase() ? "180deg" : undefined }}
            />
          )}
          {target !== undefined && <div className="pointer-events-none absolute" style={targetStyle} />}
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

  const preview: AnnArrow | null = draw ? { from: draw.from, to: draw.to, color: draw.color } : null;
  const toXY = (sq: string) => {
    const f = FILES.indexOf(sq[0]);
    const rk = parseInt(sq[1], 10);
    return { x: (orientation === "w" ? f : 7 - f) + 0.5, y: (orientation === "w" ? 8 - rk : rk - 1) + 0.5 };
  };

  const promoColumn = promo ? (orientation === "w" ? FILES.indexOf(promo.to[0]) : 7 - FILES.indexOf(promo.to[0])) : 0;
  const promoFromTop = promo ? (orientation === "w" ? promo.to[1] === "8" : promo.to[1] === "1") : true;
  const liveText = lastMove
    ? `Last move ${lastMove.from} to ${lastMove.to}. ${turn === "w" ? "White" : "Black"} to move.`
    : `Starting position. ${turn === "w" ? "White" : "Black"} to move.`;

  return (
    <div className="relative select-none" style={{ width: `${settings.boardSize}%`, maxWidth: "calc(100vw - 32px)", marginInline: "auto", background: settings.boardColors.background }}>
      <div
        ref={boardRef}
        role="grid"
        aria-label={`Chess board, ${turn === "w" ? "White" : "Black"} to move`}
        tabIndex={0}
        onKeyDown={onBoardKeyDown}
        className="chess-board relative grid aspect-square w-full touch-none grid-cols-8 grid-rows-8 overflow-hidden rounded-md shadow-xl outline-none focus-visible:ring-4 focus-visible:ring-accent"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(e) => annotate && e.preventDefault()}
        style={{
          cursor: drag?.active ? "grabbing" : "default",
          WebkitTouchCallout: "none",
          WebkitUserSelect: "none",
          border: settings.boardBorder ? `4px solid ${settings.boardColors.border}` : undefined,
          backgroundColor: settings.boardColors.background,
        }}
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
        {annotate && <AnnotationLayer annotations={ann} preview={settings.annotationStyle === "chesscom" ? null : preview} orientation={orientation} />}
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
                    requestMove(from, to, p);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={pieceAssetPath(settings.pieceSet, promo.color, p)} alt="" className="h-full w-full" draggable={false} style={{ filter: PIECE_SET_FILTERS[settings.pieceSet], rotate: faceBlackPieces && promo.color === "b" ? "180deg" : undefined }} />
                </button>
              ))}
            </div>
          </div>
        )}
        {confirmMove && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-black/65 p-3" role="dialog" aria-modal="true" aria-label="Confirm move">
            <div className="w-full max-w-xs rounded-xl border border-line bg-panel p-4 text-center shadow-2xl">
              <p className="mb-3 font-bold">Play {confirmMove.from} to {confirmMove.to}{confirmMove.promotion ? ` = ${confirmMove.promotion.toUpperCase()}` : ""}?</p>
              <div className="grid grid-cols-2 gap-2">
                <button className="btn btn-secondary" onClick={() => setConfirmMove(null)}>Cancel</button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const move = confirmMove;
                    setConfirmMove(null);
                    if (move.isPremove) onPremove?.(move.from, move.to, move.promotion);
                  else onMove?.(move.from, move.to, move.promotion);
                  }}
                >
                  Confirm move
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      {settings.screenReaderAnnouncements && <span className="sr-only" aria-live="polite">{liveText}</span>}
      {annotate && <AnnotationToolbar color={penColor} onColor={setPenColor} annotations={ann} onClear={() => setAnn(EMPTY_ANNOTATIONS)} />}
      {drag?.active && pieces[drag.from] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={pieceAssetPath(settings.pieceSet, pieces[drag.from] === pieces[drag.from].toUpperCase() ? "w" : "b", pieces[drag.from])}
          alt=""
          draggable={false}
          className="pointer-events-none fixed z-50"
          style={{
            width: boardPixelSize / 8,
            height: boardPixelSize / 8,
            left: drag.x,
            top: drag.y,
            transform: `translate(-50%, -60%) scale(1.15)${faceBlackPieces && pieces[drag.from] === pieces[drag.from].toLowerCase() ? " rotate(180deg)" : ""}`,
            filter: `${PIECE_SET_FILTERS[settings.pieceSet]} ${PIECE_COLOR_FILTERS[settings.pieceColorTheme][pieces[drag.from] === pieces[drag.from].toUpperCase() ? "w" : "b"]}`,
          }}
        />
      )}
    </div>
  );
}
