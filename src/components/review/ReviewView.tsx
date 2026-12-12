"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, Lightbulb, RefreshCw, Square, Zap } from "lucide-react";
import { CoachPanel, type CoachPreview } from "@/components/review/CoachPanel";
import { Board, type BoardArrow } from "@/components/Board";
import { EvalBar } from "@/components/EvalBar";
import { MoveList } from "@/components/MoveList";
import { ErrorBox, downloadText } from "@/components/ui";
import { useEngineRef, useLiveEval } from "@/hooks/useEngine";
import { buildPgn, pvToSan, resultFor, START_FEN, type MoveRecord } from "@/lib/chess-utils";
import { formatScore, winChance, type Score } from "@/lib/engine";
import { openingAtPly } from "@/lib/openings";
import { ANALYSIS_LEVELS, CLASS_META, CLASS_ORDER, reviewGame, type AnalysisLevel, type Classification, type GameReview } from "@/lib/review";
import { playSound, soundForMove } from "@/lib/sound";

interface Props {
  coachGameId?: string | null;
  records: MoveRecord[];
  white: string;
  black: string;
  result: string;
  termination?: string | null;
  cached: GameReview | null;
  onAnalysisDone?: (r: GameReview) => void;
}

function EvalGraph({ review, partial, ply, onSelect }: { review: GameReview | null; partial: Score[]; ply: number; onSelect: (p: number) => void }) {
  const scores = review ? review.positions.map((p) => p.score) : partial;
  if (scores.length < 2) return null;
  const n = scores.length - 1;
  const pts = scores.map((s, i) => [(i / n) * 100, 100 - winChance(s)] as const);
  const line = pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  return (
    <div className="relative">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="h-20 w-full cursor-pointer rounded-lg bg-[#403d39]"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          onSelect(Math.round(((e.clientX - r.left) / r.width) * n));
        }}
      >
        <polygon points={`0,100 ${line} 100,100`} fill="#fff" opacity="0.92" />
        <line x1="0" y1="50" x2="100" y2="50" stroke="#999" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
        {ply <= n && <line x1={(ply / n) * 100} y1="0" x2={(ply / n) * 100} y2="100" stroke="#81b64c" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
      </svg>
    </div>
  );
}

export function ReviewView({ records, white, black, result, termination, cached, onAnalysisDone, coachGameId = null }: Props) {
  const getEngine = useEngineRef();
  const [reviewState, setReviewState] = useState<{ source: GameReview | null; value: GameReview | null }>({ source: cached, value: cached });
  const review = reviewState.source === cached ? reviewState.value : cached;
  const setReview = useCallback((value: GameReview | null) => setReviewState({ source: cached, value }), [cached]);
  const [phase, setPhase] = useState<"idle" | "running" | "error">("idle");
  const [progress, setProgress] = useState({ done: 0, total: records.length + 1 });
  const [partial, setPartial] = useState<Score[]>([]);
  const [level, setLevel] = useState<AnalysisLevel>("normal");
  const [error, setError] = useState<string | null>(null);
  const [ply, setPly] = useState(0);
  const [preview, setPreview] = useState<CoachPreview | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [showArrow, setShowArrow] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  const fens = useMemo(() => [START_FEN, ...records.map((r) => r.fenAfter)], [records]);
  const fen = fens[ply] ?? START_FEN;
  const rec = ply > 0 ? records[ply - 1] : null;
  const pos = review?.positions[ply];
  const mv = ply > 0 ? review?.moves[ply - 1] : undefined;

  // Live eval before a review exists (real Stockfish, depth 12)
  const live = useLiveEval(fen, !review && phase === "idle");
  const score: Score | null = review ? (pos?.score ?? null) : phase === "running" ? (partial[ply] ?? null) : live.score;

  const start = useCallback(async () => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase("running");
    setError(null);
    setPartial([]);
    setProgress({ done: 0, total: records.length + 1 });
    try {
      const engine = getEngine();
      const r = await reviewGame(records, engine, {
        depth: ANALYSIS_LEVELS[level].depth,
        signal: ctrl.signal,
        onProgress: (done, total, p) => {
          setProgress({ done, total });
          setPartial((prev) => {
            const next = prev.slice();
            next[p.ply] = p.score;
            return next;
          });
        },
      });
      if (!r) {
        setPhase("idle");
        return;
      }
      setReview(r);
      setPhase("idle");
      onAnalysisDone?.(r);
    } catch (e) {
      setError((e as Error).message || "Analysis failed.");
      setPhase("error");
    }
  }, [records, level, getEngine, onAnalysisDone, setReview]);

  const cancel = () => {
    abortRef.current?.abort();
    getEngine().stopAll();
  };

  const go = useCallback(
    (p: number, sound = true) => {
      const np = Math.max(0, Math.min(records.length, p));
      setPreview(null);
      setPly(np);
      if (sound && np > 0) {
        const r = records[np - 1];
        playSound(soundForMove({ san: r.san, captured: r.captured }, np === records.length && r.san.includes("#")));
      }
    },
    [records],
  );

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft") go(ply - 1);
      else if (e.key === "ArrowRight") go(ply + 1);
      else if (e.key === "ArrowUp") go(0, false);
      else if (e.key === "ArrowDown") go(records.length, false);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [go, ply, records.length]);

  const classes = review?.moves.map((m) => m.classification);
  const opening = openingAtPly(records, ply);
  const bestUci = review ? pos?.best : live.result?.bestMove;
  const arrows: BoardArrow[] = [];
  if (!preview && showArrow && bestUci && ply < records.length) arrows.push({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), color: "#81b64c" });
  const badge = !preview && rec && mv ? { square: rec.to, color: CLASS_META[mv.classification].color, symbol: CLASS_META[mv.classification].symbol } : null;

  const pvSan = (position: { pv: string[] } | undefined, f: string, max = 6) => (position && position.pv.length ? pvToSan(f, position.pv, max) : []);
  const pgn = buildPgn({ white, black, result, sans: records.map((r) => r.san), termination });
  const progressPct = Math.round((progress.done / Math.max(1, progress.total)) * 100);
  const whiteResult = resultFor(result, "w");

  const playedLabel = (c: Classification) => {
    switch (c) {
      case "brilliant": return "a brilliant move!";
      case "great": return "a great move — the only good one";
      case "best": return "the best move";
      case "excellent": return "an excellent move";
      case "good": return "a good move";
      case "book": return "a book move";
      case "inaccuracy": return "an inaccuracy";
      case "mistake": return "a mistake";
      case "miss": return "a missed win";
      case "blunder": return "a blunder";
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <div className="mx-auto w-full min-w-0 max-w-[min(100%,calc(100dvh-9rem))]">
          <div className="mb-1 flex items-center justify-between px-1 text-sm font-bold">
            <span>{flipped ? white : black}</span>
            {review && <span className="text-xs text-muted">{flipped ? review.accuracy.w : review.accuracy.b}% accuracy</span>}
          </div>
          <div className="flex gap-2">
            <EvalBar score={preview ? null : score} orientation={flipped ? "b" : "w"} loading={!preview && !score && !live.error} />
            <div className="min-w-0 flex-1">
              <Board
                fen={preview?.fen ?? fen}
                orientation={flipped ? "b" : "w"}
                movable={null}
                lastMove={preview ? preview.lastMove : rec ? { from: rec.from, to: rec.to } : null}
                arrows={arrows}
                badge={badge}
              />
            </div>
          </div>
          <div className="mt-1 flex items-center justify-between px-1 text-sm font-bold">
            <span>{flipped ? black : white}</span>
            {review && <span className="text-xs text-muted">{flipped ? review.accuracy.b : review.accuracy.w}% accuracy</span>}
          </div>
          {preview && <p className="mt-2 rounded-lg bg-panel2 px-3 py-2 text-center text-xs font-bold">Variation preview · game history unchanged</p>}
          <div className="mt-3 flex items-center justify-center gap-1.5">
            <button className="btn btn-secondary !px-3" onClick={() => go(0, false)} aria-label="First move"><ChevronsLeft size={18} /></button>
            <button className="btn btn-secondary !px-5" onClick={() => go(ply - 1)} aria-label="Previous move"><ChevronLeft size={20} /></button>
            <button className="btn btn-secondary !px-5" onClick={() => go(ply + 1)} aria-label="Next move"><ChevronRight size={20} /></button>
            <button className="btn btn-secondary !px-3" onClick={() => go(records.length, false)} aria-label="Last move"><ChevronsRight size={18} /></button>
            <button className="btn btn-secondary !px-3" onClick={() => setFlipped((f) => !f)} aria-label="Flip board"><RefreshCw size={16} /></button>
          </div>
        </div>
      </div>

      <aside className="card flex flex-col gap-3 p-3 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
        <CoachPanel gameId={coachGameId} ply={ply} records={records} onPreview={setPreview} />
        <div className="flex items-center justify-between px-1">
          <h2 className="text-lg font-extrabold">Game Review</h2>
          <span className="text-xs font-bold text-muted">
            {result} {whiteResult === "unknown" ? "" : ""}
          </span>
        </div>

        {phase === "running" ? (
          <div className="space-y-2 rounded-xl bg-panel2 p-4">
            <div className="flex items-center justify-between text-sm font-bold">
              <span>Stockfish is analysing… {progress.done}/{progress.total}</span>
              <span>{progressPct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-bg"><div className="h-full bg-accent transition-all" style={{ width: `${progressPct}%` }} /></div>
            <p className="text-xs text-muted">Depth {ANALYSIS_LEVELS[level].depth} · every position of the game is evaluated by the engine.</p>
            <button className="btn btn-secondary w-full" onClick={cancel}><Square size={14} /> Cancel analysis</button>
          </div>
        ) : (
          <div className="space-y-2 rounded-xl bg-panel2 p-3">
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(ANALYSIS_LEVELS) as AnalysisLevel[]).map((k) => (
                <button key={k} onClick={() => setLevel(k)} className={`btn !min-h-9 !px-2 text-sm ${level === k ? "btn-primary" : "btn-secondary"}`}>{ANALYSIS_LEVELS[k].label}</button>
              ))}
            </div>
            <p className="px-1 text-xs text-muted">{ANALYSIS_LEVELS[level].hint}. Deeper analysis is more accurate but takes longer.</p>
            <button className="btn btn-primary w-full" onClick={start}>
              <Zap size={16} /> {review ? "Re-analyse" : "Analyse game"}
              {review && <span className="text-xs font-normal opacity-80">(saved: depth {review.depth})</span>}
            </button>
          </div>
        )}
        {error && <ErrorBox>Stockfish error: {error}</ErrorBox>}
        {live.error && !review && <ErrorBox>Engine unavailable: {live.error}</ErrorBox>}

        {phase === "running" && <EvalGraph review={null} partial={partial} ply={ply} onSelect={go} />}
        {review && <EvalGraph review={review} partial={[]} ply={ply} onSelect={go} />}

        {/* Current position insight */}
        <div className="space-y-1.5 rounded-xl border border-line p-3 text-sm transition-colors" style={mv ? { borderInlineStart: `4px solid ${CLASS_META[mv.classification].color}` } : undefined}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">{preview ? "Game position evaluation" : "Evaluation"}</span>
            <span className="rounded bg-bg px-2 py-0.5 font-mono font-bold">{formatScore(score)}</span>
          </div>
          {opening && (
            <div className="flex items-start gap-2 text-sm">
              <BookOpen size={16} className="mt-0.5 shrink-0 text-muted" />
              <span><b>{opening.eco}</b> · {opening.name}</span>
            </div>
          )}
          {rec && mv && (
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold" style={{ color: CLASS_META[mv.classification].color }}>
                <span className="inline-grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] text-white" style={{ background: CLASS_META[mv.classification].color }}>{CLASS_META[mv.classification].symbol}</span>
                {rec.san} is {playedLabel(mv.classification)}
              </div>
              <div className="text-xs text-muted">
                Win chances ({rec.color === "w" ? "White" : "Black"}): {mv.winBefore.toFixed(0)}% → {mv.winAfter.toFixed(0)}% · accuracy {mv.accuracy.toFixed(0)}%
              </div>
              {!mv.playedBest && mv.bestSan && (
                <div className="rounded-lg bg-panel2 px-2.5 py-1.5">
                  <span className="text-muted">Best was </span><b>{mv.bestSan}</b>
                  <span className="text-muted"> ({formatScore(review!.positions[ply - 1].score)})</span>
                  <div className="font-mono text-xs text-muted">
                    {pvSan(review!.positions[ply - 1], rec.fenBefore).join(" ")}
                  </div>
                </div>
              )}
            </div>
          )}
          {ply === 0 && !review && <p className="text-xs text-muted">Press “Analyse game” to have Stockfish grade every move. You can still step through the game below.</p>}
          {ply < records.length && (bestUci || pos) && (
            <div className="flex items-start gap-2 border-t border-line pt-1.5">
              <Lightbulb size={16} className="mt-0.5 shrink-0 text-yellow-500" />
              <div className="min-w-0">
                <div>
                  <span className="text-muted">Engine suggests </span>
                  <b>{bestUci ? (pvToSan(fen, [bestUci], 1)[0] ?? bestUci) : "…"}</b>
                  {live.result && !review && <span className="text-xs text-muted"> (depth {live.result.depth})</span>}
                </div>
                <div className="break-words font-mono text-xs text-muted">
                  {review ? pvSan(pos, fen, 8).join(" ") : live.result?.lines[0] ? pvToSan(fen, live.result.lines[0].pv, 8).join(" ") : ""}
                </div>
              </div>
              <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-1 text-xs text-muted">
                <input type="checkbox" checked={showArrow} onChange={(e) => setShowArrow(e.target.checked)} className="accent-[var(--accent)]" /> arrow
              </label>
            </div>
          )}
        </div>

        {review && (
          <div className="rounded-xl border border-line p-3">
            <div className="mb-2 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-white py-2 text-gray-900"><div className="text-2xl font-extrabold">{review.accuracy.w}</div><div className="truncate px-1 text-xs font-bold">{white} · accuracy</div></div>
              <div className="rounded-lg bg-[#403d39] py-2 text-white"><div className="text-2xl font-extrabold">{review.accuracy.b}</div><div className="truncate px-1 text-xs font-bold">{black} · accuracy</div></div>
            </div>
            <table className="w-full text-sm">
              <tbody>
                {CLASS_ORDER.map((c) => (
                  <tr key={c} className="border-t border-line first:border-0">
                    <td className="py-1 text-right font-mono font-bold tabular-nums">{review.counts.w[c]}</td>
                    <td className="px-2 py-1">
                      <span className="flex items-center justify-center gap-2 font-semibold" style={{ color: CLASS_META[c].color }}>
                        <span className="inline-grid h-4 min-w-4 place-items-center rounded-full px-0.5 text-[9px] font-extrabold text-white" style={{ background: CLASS_META[c].color }}>{CLASS_META[c].symbol}</span>
                        {CLASS_META[c].label}
                      </span>
                    </td>
                    <td className="py-1 text-left font-mono font-bold tabular-nums">{review.counts.b[c]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] leading-snug text-muted">
              Accuracy uses the Lichess win-probability model: each move is scored by the winning chances it gave up, then combined by a volatility-weighted and harmonic mean. Brilliant/Great need extra logic (a sound sacrifice / an only-move), not just the engine&apos;s top choice.
            </p>
          </div>
        )}

        <div className="rounded-xl border border-line p-2">
          <MoveList records={records} current={ply} onSelect={(p) => go(p)} classes={classes} />
        </div>
        <button className="btn btn-secondary" onClick={() => downloadText("game.pgn", pgn)}><Download size={16} /> Export PGN</button>
      </aside>
    </div>
  );
}
