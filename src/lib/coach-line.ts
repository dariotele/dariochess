import { Chess, type Square } from "chess.js";

export interface CoachLineMove { uci: string; san: string; from: string; to: string; fen: string; capture?: string; color: "w" | "b" }
export interface CoachLine { label: string; startFen: string; moves: CoachLineMove[]; evaluation: string | null }
const names: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** Replay the complete requested PV: reject the entire line if any move is invalid. */
export function makeCoachLine(label: string, startFen: string, pv: string[], evaluation: string | null): CoachLine {
  const chess = new Chess(startFen);
  const moves: CoachLineMove[] = [];
  for (const uci of pv) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) throw new Error("Invalid engine variation.");
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    if (!move) throw new Error("Illegal engine variation.");
    moves.push({ uci, san: move.san, from: move.from, to: move.to, fen: chess.fen(), color: move.color, ...(move.captured ? { capture: names[move.captured] } : {}) });
  }
  return { label, startFen, moves, evaluation };
}
/** White material minus Black material; promotions are counted at their current piece value. */
export function materialBalance(fen: string): number {
  const chess = new Chess(fen);
  return chess.board().flat().reduce((sum, p) => sum + (p ? (p.color === "w" ? 1 : -1) * values[p.type] : 0), 0);
}
/** Board-level attack status, not a claim that a capture or tactical win is sound. */
export function exposedPiece(fen: string, square: string): string | null {
  const chess = new Chess(fen);
  const piece = chess.get(square as Square);
  if (!piece || piece.type === "k") return null;
  const opponent = piece.color === "w" ? "b" : "w";
  if (chess.isAttacked(square as Square, opponent) && !chess.isAttacked(square as Square, piece.color)) return `${piece.color === "w" ? "White" : "Black"}'s ${names[piece.type]} on ${square} is geometrically attacked and has no geometric defender in this position. This does not establish a winning capture.`;
  return null;
}
/** Identify simultaneous geometric attacks by the piece on the specified square; no claim of a winning tactic. */
export function forkTargets(fen: string, square: string): string[] {
  const chess = new Chess(fen);
  const piece = chess.get(square as Square);
  if (!piece) return [];
  const targets: string[] = [];
  for (const rank of chess.board()) for (const target of rank) {
    if (target && target.color !== piece.color && chess.attackers(target.square, piece.color).includes(square as Square)) targets.push(`${names[target.type]} on ${target.square}`);
  }
  return targets.length >= 2 ? targets : [];
}
