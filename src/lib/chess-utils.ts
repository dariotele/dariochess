import { Chess, type Move } from "chess.js";

export type Color = "w" | "b";
export type PieceSymbol = "p" | "n" | "b" | "r" | "q" | "k";

export interface MoveRecord {
  san: string;
  uci: string;
  from: string;
  to: string;
  color: Color;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  fenBefore: string;
  fenAfter: string;
}

export type GameResult = "1-0" | "0-1" | "1/2-1/2" | "*";

export interface GameEnd {
  over: boolean;
  result: GameResult;
  termination: string | null;
  /** Human readable explanation, e.g. "Checkmate — White wins" */
  message: string;
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function toRecord(m: Move): MoveRecord {
  return {
    san: m.san,
    uci: m.from + m.to + (m.promotion ?? ""),
    from: m.from,
    to: m.to,
    color: m.color,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion,
    fenBefore: m.before,
    fenAfter: m.after,
  };
}

export function detectGameEnd(chess: Chess): GameEnd {
  if (chess.isCheckmate()) {
    const winner = chess.turn() === "w" ? "Black" : "White";
    return {
      over: true,
      result: chess.turn() === "w" ? "0-1" : "1-0",
      termination: "checkmate",
      message: `Checkmate — ${winner} wins`,
    };
  }
  if (chess.isStalemate())
    return { over: true, result: "1/2-1/2", termination: "stalemate", message: "Draw by stalemate" };
  if (chess.isInsufficientMaterial())
    return { over: true, result: "1/2-1/2", termination: "insufficient", message: "Draw — insufficient material" };
  if (chess.isThreefoldRepetition())
    return { over: true, result: "1/2-1/2", termination: "repetition", message: "Draw by threefold repetition" };
  if (chess.isDrawByFiftyMoves())
    return { over: true, result: "1/2-1/2", termination: "fifty-move", message: "Draw by the fifty-move rule" };
  return { over: false, result: "*", termination: null, message: "" };
}

export function terminationMessage(result: string | null, termination: string | null): string {
  const winner = result === "1-0" ? "White" : result === "0-1" ? "Black" : null;
  const loser = result === "1-0" ? "Black" : "White";
  switch (termination) {
    case "checkmate":
      return `Checkmate — ${winner} wins`;
    case "resignation":
      return `${loser} resigned — ${winner} wins`;
    case "timeout":
      return `${loser} ran out of time — ${winner} wins`;
    case "abandoned":
      return `${loser} abandoned the game — ${winner} wins`;
    case "stalemate":
      return "Draw by stalemate";
    case "insufficient":
      return "Draw — insufficient material";
    case "repetition":
      return "Draw by threefold repetition";
    case "fifty-move":
      return "Draw by the fifty-move rule";
    case "agreement":
      return "Draw by agreement";
    case "timeout-insufficient":
      return "Draw — time out vs insufficient material";
    default:
      return result === "1/2-1/2" ? "Draw" : winner ? `${winner} wins` : "Game over";
  }
}

export function replay(sans: string[], startFen?: string): { chess: Chess; records: MoveRecord[] } {
  const chess = startFen && startFen !== START_FEN ? new Chess(startFen) : new Chess();
  const records: MoveRecord[] = [];
  for (const san of sans) {
    const m = chess.move(san);
    records.push(toRecord(m));
  }
  return { chess, records };
}

export interface ParsedPgn {
  headers: Record<string, string>;
  records: MoveRecord[];
  startFen: string;
  result: GameResult;
}

export function parsePgn(pgn: string): ParsedPgn {
  const chess = new Chess();
  chess.loadPgn(pgn.trim());
  const headers = chess.header() as Record<string, string>;
  const records = chess.history({ verbose: true }).map(toRecord);
  if (records.length === 0) throw new Error("The PGN contains no moves.");
  const startFen = records[0].fenBefore;
  let result = (headers.Result as GameResult | undefined) ?? "*";
  if (!["1-0", "0-1", "1/2-1/2", "*"].includes(result)) result = "*";
  if (result === "*") {
    const end = detectGameEnd(chess);
    if (end.over) result = end.result;
  }
  return { headers, records, startFen, result };
}

export function buildPgn(opts: {
  white: string;
  black: string;
  result: string;
  sans: string[];
  termination?: string | null;
  timeControl?: string | null;
  event?: string;
  date?: Date;
}): string {
  const d = opts.date ?? new Date();
  const date = `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;
  const clean = (s: string) => s.replace(/["\\\r\n]/g, "");
  const tags = [
    ["Event", opts.event ?? "Casual Game"],
    ["Site", "Gambit"],
    ["Date", date],
    ["White", opts.white],
    ["Black", opts.black],
    ["Result", opts.result],
  ];
  if (opts.timeControl) tags.push(["TimeControl", opts.timeControl]);
  if (opts.termination) tags.push(["Termination", opts.termination]);
  const head = tags.map(([k, v]) => `[${k} "${clean(v)}"]`).join("\n");
  let body = "";
  opts.sans.forEach((san, i) => {
    if (i % 2 === 0) body += `${i / 2 + 1}. `;
    body += san + " ";
  });
  return `${head}\n\n${body.trim()} ${opts.result}`.trim() + "\n";
}

/** Convert a UCI principal variation into SAN from a given FEN. Stops at the first illegal move. */
export function pvToSan(fen: string, pv: string[], max = 8): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, max)) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

export function uciToSan(fen: string, uci: string | null | undefined): string | null {
  if (!uci) return null;
  return pvToSan(fen, [uci], 1)[0] ?? null;
}

const START_COUNTS: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };

export interface Material {
  /** Pieces captured BY white (i.e. black pieces missing from the board) */
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  /** Positive = white ahead in material points */
  diff: number;
}

export function materialFromFen(fen: string): Material {
  const board = fen.split(" ")[0];
  const counts = { w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 } };
  for (const ch of board) {
    if (/[a-zA-Z]/.test(ch)) {
      const color: Color = ch === ch.toUpperCase() ? "w" : "b";
      counts[color][ch.toLowerCase() as PieceSymbol]++;
    }
  }
  const order: PieceSymbol[] = ["q", "r", "b", "n", "p"];
  const missing = (c: Color) => {
    const arr: PieceSymbol[] = [];
    for (const t of order) {
      // promotions can make counts exceed start counts; clamp
      const n = Math.max(0, START_COUNTS[t] - counts[c][t]);
      for (let i = 0; i < n; i++) arr.push(t);
    }
    return arr;
  };
  const score = (c: Color) => order.reduce((s, t) => s + counts[c][t] * PIECE_VALUES[t], 0);
  return {
    capturedByWhite: missing("b"),
    capturedByBlack: missing("w"),
    diff: score("w") - score("b"),
  };
}

export function formatClock(ms: number): string {
  const total = Math.max(0, ms);
  if (total < 10_000) {
    const tenths = Math.floor((total % 1000) / 100);
    return `0:0${Math.floor(total / 1000)}.${tenths}`;
  }
  const s = Math.floor(total / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export interface TimeControl {
  base: number; // seconds
  inc: number; // seconds
}

export function tcLabel(tc: TimeControl | null | undefined): string {
  if (!tc || tc.base === 0 && tc.inc === 0) return "Untimed";
  const b = tc.base % 60 === 0 ? `${tc.base / 60}` : `${(tc.base / 60).toFixed(1)}`;
  return `${b}+${tc.inc}`;
}

export function tcCategory(tc: TimeControl): "Bullet" | "Blitz" | "Rapid" | "Classical" {
  const est = tc.base + 40 * tc.inc;
  if (est < 180) return "Bullet";
  if (est < 600) return "Blitz";
  if (est < 1800) return "Rapid";
  return "Classical";
}

export function resultFor(result: string, color: Color | null): "win" | "loss" | "draw" | "unknown" {
  if (result === "1/2-1/2") return "draw";
  if (result === "*" || !color) return "unknown";
  return (result === "1-0" && color === "w") || (result === "0-1" && color === "b") ? "win" : "loss";
}
