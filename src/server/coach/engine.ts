import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import type { AnalysisHandle, AnalysisResult, EngineLine, Score, StockfishEngine } from "@/lib/engine";
import { Chess } from "chess.js";
import { reviewGame, type GameReview } from "@/lib/review";
import type { MoveRecord } from "@/lib/chess-utils";

/** A short-lived, server-side UCI process. Never accepts UCI commands from a client. */
class ServerStockfish {
  private proc: ChildProcessWithoutNullStreams;
  private listeners = new Set<(line: string) => void>();
  private failure: Error | null = null;
  constructor() {
    this.proc = spawn(process.execPath, [resolve(process.cwd(), "public/stockfish/stockfish-19-lite-single.js")], { stdio: "pipe" });
    createInterface({ input: this.proc.stdout }).on("line", (line) => { for (const fn of this.listeners) fn(line); });
    this.proc.stderr.resume();
    this.proc.stdin.on("error", () => { this.failure = new Error("Stockfish input became unavailable."); });
    this.proc.on("error", () => { this.failure = new Error("Stockfish could not start."); });
    this.proc.on("exit", () => { this.failure ??= new Error("Stockfish stopped unexpectedly."); });
  }
  private async command(command: string, end: (line: string) => boolean, onLine?: (line: string) => void): Promise<void> {
    if (this.failure) throw this.failure;
    await new Promise<void>((resolvePromise, reject) => {
      let done = false;
      const finish = (err?: Error) => { if (done) return; done = true; clearTimeout(timer); this.listeners.delete(handler); this.proc.off("exit", exited); this.proc.off("error", exited); err ? reject(err) : resolvePromise(); };
      const handler = (line: string) => { onLine?.(line); if (end(line)) finish(); };
      const exited = () => finish(new Error("Stockfish became unavailable."));
      const timer = setTimeout(() => { this.proc.kill(); finish(new Error("Stockfish analysis timed out.")); }, 15_000);
      this.listeners.add(handler); this.proc.once("exit", exited); this.proc.once("error", exited);
      this.proc.stdin.write(command + "\n");
    });
  }
  async init() {
    await this.command("uci", (line) => line === "uciok");
    this.proc.stdin.write("setoption name Threads value 1\nsetoption name Hash value 16\nsetoption name MultiPV value 2\n");
    await this.command("isready", (line) => line === "readyok");
  }
  analyze(fen: string, options: { depth?: number }): AnalysisHandle {
    const promise = (async (): Promise<AnalysisResult> => {
      const lines = new Map<number, EngineLine>();
      let bestMove: string | null = null;
      const whiteToMove = fen.split(" ")[1] === "w";
      this.proc.stdin.write(`position fen ${fen}\n`);
      await this.command(`go depth ${options.depth ?? 8}`, (line) => {
        if (!line.startsWith("bestmove ")) return false;
        const best = line.split(" ")[1];
        bestMove = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(best) ? best : null;
        return true;
      }, (line) => {
        if (!line.startsWith("info ") || /\b(lowerbound|upperbound)\b/.test(line)) return;
        const d = line.match(/\bdepth (\d+)/), n = line.match(/\bmultipv (\d+)/), s = line.match(/\bscore (cp|mate) (-?\d+)/), pv = line.match(/\bpv (.+)$/);
        if (!d || !s || !pv) return;
        const moves = pv[1].trim().split(/\s+/);
        if (!moves.every((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))) return;
        const value = Number(s[2]) * (whiteToMove ? 1 : -1);
        const score: Score = s[1] === "cp" ? { cp: value } : { mate: value };
        const index = Number(n?.[1] ?? 1);
        lines.set(index, { multipv: index, depth: Number(d[1]), score, pv: moves });
      });
      const sorted = [...lines.values()].sort((a, b) => a.multipv - b.multipv);
      if (!sorted.length || !bestMove || sorted[0].pv[0] !== bestMove) throw new Error("Stockfish returned incomplete analysis.");
      for (const line of sorted) {
        const chess = new Chess(fen);
        try {
          for (const uci of line.pv) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        } catch { throw new Error("Stockfish returned an invalid continuation."); }
      }
      return { fen, depth: sorted[0].depth, lines: sorted, bestMove, stopped: false };
    })();
    return { promise, cancel: () => this.close() };
  }
  close() { this.proc.kill(); }
}

export const COACH_DEPTH = 8;
export async function analyzeGame(records: MoveRecord[]): Promise<GameReview> {
  if (!records.length || records.length > 120) throw new Error("AI Coach supports games with 1–120 half-moves.");
  const engine = new ServerStockfish();
  const controller = new AbortController();
  const timer = setTimeout(() => { controller.abort(); engine.close(); }, 90_000);
  try {
    await engine.init();
    const review = await reviewGame(records, engine as unknown as StockfishEngine, { depth: COACH_DEPTH, signal: controller.signal });
    if (!review) throw new Error("Stockfish analysis was interrupted.");
    return review;
  } finally { clearTimeout(timer); engine.close(); }
}
