import { Chess } from "chess.js";
import { materialFromFen, pvToSan, uciToSan, type Color, type MoveRecord } from "./chess-utils";
import { winChance, type Score, type StockfishEngine } from "./engine";
import { openingForFen } from "./openings";

/**
 * GAME REVIEW
 * -----------
 * For every position of the game Stockfish is asked (MultiPV 2) for the best move and an evaluation.
 * For each move played we compare the evaluation of the position before (the best the mover could get)
 * with the evaluation of the position after, measured as *winning chances* (expected score), not raw centipawns,
 * so a 3-pawn loss when already +10 is not punished like a 3-pawn loss in a level position.
 *
 * Win% loss thresholds (percentage points of winning chances given up by the mover):
 *   best move played ............ Best
 *   < 2 ......................... Excellent
 *   < 5 ......................... Good
 *   < 10 ........................ Inaccuracy
 *   < 20 ........................ Mistake
 *   >= 20 ....................... Blunder
 *
 * Special classes need extra logic beyond "is it the engine's top move":
 *   Brilliant  = (best or within 2%) AND a genuine material sacrifice (the engine's own continuation leaves the mover
 *                at least 2 points of material down after 4 plies) AND the mover is not already totally winning
 *                (<92%) AND is not worse afterwards (>=45%).
 *   Great      = the engine's best move AND an "only move": the second-best move is >=15% worse in winning chances,
 *                and there was more than one legal move.
 *   Missed win = the mover was clearly winning (>=85% or forced mate) and the move let it slip to 35-65%.
 *   Book       = the resulting position is in the ECO opening database and the move is not a mistake.
 *
 * Accuracy per move follows the Lichess formula  103.1668 * exp(-0.04354 * winLoss) - 3.1669 (+1 uncertainty bonus),
 * and game accuracy is the mean of the volatility-weighted mean and the harmonic mean of the move accuracies.
 */

export type Classification =
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "book"
  | "inaccuracy"
  | "mistake"
  | "blunder"
  | "miss";

export const CLASS_META: Record<Classification, { label: string; color: string; symbol: string }> = {
  brilliant: { label: "Brilliant", color: "#1baca6", symbol: "!!" },
  great: { label: "Great", color: "#5c8bb0", symbol: "!" },
  best: { label: "Best", color: "#81b64c", symbol: "★" },
  excellent: { label: "Excellent", color: "#96bc4b", symbol: "✓" },
  good: { label: "Good", color: "#a3b18a", symbol: "✓" },
  book: { label: "Book", color: "#a88865", symbol: "📖" },
  inaccuracy: { label: "Inaccuracy", color: "#f7c631", symbol: "?!" },
  mistake: { label: "Mistake", color: "#e58f2a", symbol: "?" },
  blunder: { label: "Blunder", color: "#ca3431", symbol: "??" },
  miss: { label: "Missed win", color: "#dbac16", symbol: "✗" },
};

export const CLASS_ORDER: Classification[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

export interface PositionReview {
  score: Score;
  best: string | null;
  /** Engine's best continuation (UCI), up to 8 plies */
  pv: string[];
  /** Score of the 2nd best move, if any (White's perspective) */
  second?: Score;
  depth: number;
}

export interface MoveReview {
  classification: Classification;
  /** winning chances (0-100) of the mover before / after the move */
  winBefore: number;
  winAfter: number;
  loss: number;
  accuracy: number;
  bestUci: string | null;
  bestSan: string | null;
  playedBest: boolean;
}

export interface GameReview {
  version: 1;
  depth: number;
  positions: PositionReview[];
  moves: MoveReview[];
  accuracy: { w: number; b: number };
  counts: { w: Record<Classification, number>; b: Record<Classification, number> };
  createdAt: number;
}

export const ANALYSIS_LEVELS = {
  quick: { label: "Quick", depth: 10, hint: "Depth 10 — fastest, good for a first look" },
  normal: { label: "Normal", depth: 14, hint: "Depth 14 — balanced speed and accuracy" },
  deep: { label: "Deep", depth: 18, hint: "Depth 18 — most accurate, can take several minutes" },
} as const;
export type AnalysisLevel = keyof typeof ANALYSIS_LEVELS;

function emptyCounts(): Record<Classification, number> {
  return { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, blunder: 0, miss: 0 };
}

function moverWin(scoreWhite: Score, color: Color) {
  const w = winChance(scoreWhite);
  return color === "w" ? w : 100 - w;
}

/** Net material (points) from the mover's perspective after playing a PV from a position. */
function materialAfterPv(fen: string, color: Color, pv: string[]): number {
  const chess = new Chess(fen);
  // use an even number of plies so the exchange is finished on the mover's move
  const plies = Math.min(pv.length, 4) - (Math.min(pv.length, 4) % 2);
  for (let i = 0; i < plies; i++) {
    try {
      chess.move({ from: pv[i].slice(0, 2), to: pv[i].slice(2, 4), promotion: pv[i][4] });
    } catch {
      break;
    }
  }
  const d = materialFromFen(chess.fen()).diff;
  return color === "w" ? d : -d;
}

export function accuracyFromLoss(loss: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669 + 1;
  return Math.max(0, Math.min(100, a));
}

function gameAccuracy(accs: number[], wins: number[], startIdx: number): number {
  // accs/wins are for one colour: wins[k] is the White-perspective win% volatility weight for that move
  if (accs.length === 0) return 100;
  void startIdx;
  const totalW = wins.reduce((s, w) => s + w, 0);
  const weighted = accs.reduce((s, a, i) => s + a * wins[i], 0) / (totalW || 1);
  const harmonic = accs.length / accs.reduce((s, a) => s + 1 / Math.max(a, 1), 0);
  return Math.round(((weighted + harmonic) / 2) * 10) / 10;
}

function stdev(xs: number[]) {
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
}

export interface ReviewOptions {
  depth: number;
  onProgress?: (done: number, total: number, partial: { ply: number; score: Score }) => void;
  signal?: AbortSignal;
}

function terminalScore(chess: Chess): Score | null {
  if (chess.isCheckmate()) return { mate: 0, cp: chess.turn() === "w" ? -1 : 1 };
  if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial()) return { cp: 0 };
  return null;
}

/** Runs the full review. Returns null if aborted. */
export async function reviewGame(
  records: MoveRecord[],
  engine: StockfishEngine,
  opts: ReviewOptions,
): Promise<GameReview | null> {
  const n = records.length;
  const fens = [records[0].fenBefore, ...records.map((r) => r.fenAfter)];
  const positions: PositionReview[] = [];

  for (let i = 0; i <= n; i++) {
    if (opts.signal?.aborted) return null;
    const term = terminalScore(new Chess(fens[i]));
    if (term) {
      positions.push({ score: term, best: null, pv: [], depth: 0 });
    } else {
      const handle = engine.analyze(fens[i], { depth: opts.depth, multipv: 2 });
      const onAbort = () => {
        handle.cancel();
      };
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      const res = await handle.promise;
      opts.signal?.removeEventListener("abort", onAbort);
      if (opts.signal?.aborted || res.stopped) return null;
      const top = res.lines[0];
      if (!top) throw new Error("Stockfish returned no evaluation for a position.");
      positions.push({
        score: top.score,
        best: res.bestMove,
        pv: top.pv.slice(0, 8),
        second: res.lines[1]?.score,
        depth: res.depth,
      });
    }
    opts.onProgress?.(i + 1, n + 1, { ply: i, score: positions[i].score });
  }

  const moves: MoveReview[] = [];
  const counts = { w: emptyCounts(), b: emptyCounts() };
  const winSeq = positions.map((p) => winChance(p.score)); // White's winning chances per position
  const ws = Math.max(2, Math.min(8, Math.floor(n / 10)));
  const accs: Record<Color, number[]> = { w: [], b: [] };
  const weights: Record<Color, number[]> = { w: [], b: [] };

  for (let i = 0; i < n; i++) {
    const r = records[i];
    const c = r.color;
    const before = positions[i];
    const after = positions[i + 1];
    const wb = moverWin(before.score, c);
    const wa = moverWin(after.score, c);
    const playedBest = !!before.best && before.best === r.uci;
    const loss = playedBest ? 0 : Math.max(0, wb - wa);
    const legalCount = new Chess(r.fenBefore).moves().length;

    let cls: Classification;
    if (playedBest) cls = "best";
    else if (loss < 2) cls = "excellent";
    else if (loss < 5) cls = "good";
    else if (loss < 10) cls = "inaccuracy";
    else if (loss < 20) cls = "mistake";
    else cls = "blunder";

    if ((cls === "inaccuracy" || cls === "mistake" || cls === "blunder") && wb >= 85 && wa < 65 && wa >= 35)
      cls = "miss";

    if (cls === "best" || cls === "excellent") {
      // Brilliant: sacrifice that holds up
      if (wb < 92 && wa >= 45 && !r.promotion && after.pv.length >= 2) {
        const m0 = materialAfterPv(r.fenBefore, c, []);
        // material (mover's perspective) once the engine's continuation has played out
        const mEnd = materialAfterPv(r.fenAfter, c, after.pv);
        if (mEnd <= m0 - 2) cls = "brilliant";
      }
      // Great: only-move
      if (cls === "best" && legalCount > 1 && before.second) {
        const ws2 = moverWin(before.second, c);
        if (wb - ws2 >= 15 && wb < 98) cls = "great";
      }
    }
    if ((cls === "best" || cls === "excellent" || cls === "good") && openingForFen(r.fenAfter)) cls = "book";

    const acc = accuracyFromLoss(loss);
    const lo = Math.max(0, i - Math.floor(ws / 2));
    const hi = Math.min(n, i + Math.ceil(ws / 2));
    const weight = Math.max(0.5, Math.min(12, stdev(winSeq.slice(lo, hi + 1))));
    accs[c].push(acc);
    weights[c].push(weight);
    counts[c][cls]++;

    moves.push({
      classification: cls,
      winBefore: wb,
      winAfter: wa,
      loss,
      accuracy: acc,
      bestUci: before.best,
      bestSan: uciToSan(r.fenBefore, before.best),
      playedBest,
    });
  }

  return {
    version: 1,
    depth: opts.depth,
    positions,
    moves,
    accuracy: { w: gameAccuracy(accs.w, weights.w, 0), b: gameAccuracy(accs.b, weights.b, 1) },
    counts,
    createdAt: Date.now(),
  };
}

export { pvToSan };
