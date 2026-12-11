import { Chess } from "chess.js";
import type { Color } from "./chess-utils";

export type Promotion = "q" | "r" | "b" | "n";
export interface Premove { from: string; to: string; promotion?: Promotion; ply: number; moves: string[] }
export interface PremoveTarget { to: string; promotion?: string; captured?: string; flags: string }

/**
 * Geometric candidates, not legal moves. The opponent's next move can alter
 * blockers, checks and captures, so every queued move MUST be revalidated.
 */
export function premoveTargets(pieces: Record<string, string>, color: Color): Map<string, PremoveTarget[]> {
  const files = "abcdefgh";
  const result = new Map<string, PremoveTarget[]>();
  for (const [from, piece] of Object.entries(pieces)) {
    if ((piece === piece.toUpperCase() ? "w" : "b") !== color) continue;
    const x = files.indexOf(from[0]), y = Number(from[1]);
    const type = piece.toLowerCase();
    const options: PremoveTarget[] = [];
    for (let tx = 0; tx < 8; tx++) for (let ty = 1; ty <= 8; ty++) {
      const dx = tx - x, dy = ty - y;
      if (!dx && !dy) continue;
      const to = files[tx] + ty, occupant = pieces[to];
      // Clicking a friendly piece continues to select it rather than queuing a move.
      if (occupant && (occupant === occupant.toUpperCase() ? "w" : "b") === color) continue;
      const ax = Math.abs(dx), ay = Math.abs(dy);
      const straight = !dx || !dy, diagonal = ax === ay;
      let allowed = false;
      if (type === "n") allowed = (ax === 1 && ay === 2) || (ax === 2 && ay === 1);
      else if (type === "k") allowed = Math.max(ax, ay) === 1 || (dy === 0 && ax === 2 && from === (color === "w" ? "e1" : "e8"));
      else if (type === "p") {
        const direction = color === "w" ? 1 : -1;
        const start = color === "w" ? 2 : 7;
        allowed = (dy === direction && ax <= 1) || (dx === 0 && y === start && dy === 2 * direction);
      } else {
        allowed = type === "b" ? diagonal : type === "r" ? straight : type === "q" && (straight || diagonal);
        if (allowed) {
          // Friendly blockers cannot be moved by us before this premove executes.
          // Opposing blockers may move away; server-side validation decides later.
          const sx = Math.sign(dx), sy = Math.sign(dy);
          for (let xx = x + sx, yy = y + sy; xx !== tx || yy !== ty; xx += sx, yy += sy) {
            const blocker = pieces[files[xx] + yy];
            if (blocker && (blocker === blocker.toUpperCase() ? "w" : "b") === color) { allowed = false; break; }
          }
        }
      }
      if (!allowed) continue;
      options.push({ to, captured: occupant, flags: "", ...(type === "p" && (ty === 1 || ty === 8) ? { promotion: "q" as const } : {}) });
    }
    if (options.length) result.set(from, options);
  }
  return result;
}

/** A queued move is never authority: accept it only for the immediately next
 * position and only if it is legal in the server's full move history. */
export function resolvePremove(premove: Premove, game: { status: string; moves: string[]; turn: Color }, color: Color): "wait" | "play" | "discard" {
  if (game.status !== "active" || game.moves.length < premove.ply ||
      !premove.moves.every((move, i) => game.moves[i] === move)) return "discard";
  if (game.moves.length === premove.ply) return "wait";
  if (game.moves.length !== premove.ply + 1 || game.turn !== color) return "discard";
  try {
    const chess = new Chess();
    for (const san of game.moves) chess.move(san);
    chess.move({ from: premove.from, to: premove.to, promotion: premove.promotion });
    return "play";
  } catch {
    return "discard";
  }
}
