/**
 * Stockfish (stockfish.js 19, "lite single-threaded" WASM build) running in a Web Worker.
 * Talks the UCI protocol over postMessage. Files are served from /public/stockfish.
 * The single-threaded build needs no SharedArrayBuffer / COOP+COEP headers, so it works on any static host.
 */

export interface Score {
  cp?: number;
  mate?: number;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  /** Always from WHITE's point of view */
  score: Score;
  /** Principal variation in UCI notation */
  pv: string[];
}

export interface AnalysisResult {
  fen: string;
  depth: number;
  lines: EngineLine[];
  bestMove: string | null;
  stopped: boolean;
}

export interface AnalyzeOptions {
  depth?: number;
  movetime?: number;
  multipv?: number;
  /** Stockfish "Skill Level" 0-20 (20 = full strength) */
  skill?: number;
  useCache?: boolean;
}

export const ENGINE_PATH = "/stockfish/stockfish-19-lite-single.js";

interface Job {
  fen: string;
  opts: Required<Pick<AnalyzeOptions, "multipv" | "skill">> & AnalyzeOptions;
  lines: Map<number, EngineLine>;
  stopped: boolean;
  resolve: (r: AnalysisResult) => void;
  onUpdate?: (r: AnalysisResult) => void;
  cacheKey: string | null;
}

export interface AnalysisHandle {
  promise: Promise<AnalysisResult>;
  cancel: () => void;
}

const cache = new Map<string, AnalysisResult>();
const CACHE_MAX = 3000;

function fenKey(fen: string) {
  return fen.split(" ").slice(0, 4).join(" ");
}

export class StockfishEngine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private active: Job | null = null;
  private queue: Job[] = [];
  private multipv = 1;
  private skill = 20;
  private terminated = false;
  engineName = "";

  /** Loads the worker and completes the UCI handshake. Rejects if the engine cannot load. */
  init(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (msg: string) => {
        if (settled) return;
        settled = true;
        reject(new Error(msg));
      };
      try {
        if (typeof Worker === "undefined") throw new Error("Web Workers are not supported in this browser.");
        const w = new Worker(ENGINE_PATH);
        this.worker = w;
        const timer = setTimeout(() => fail("Stockfish took too long to start."), 30_000);
        w.onerror = (e) => {
          clearTimeout(timer);
          fail(`Stockfish failed to load (${e.message || "worker error"}).`);
        };
        w.onmessage = (ev: MessageEvent) => {
          const line = typeof ev.data === "string" ? ev.data : String(ev.data);
          if (!settled) {
            if (line.startsWith("id name ")) this.engineName = line.slice(8);
            if (line === "uciok") {
              w.postMessage("setoption name Hash value 32");
              w.postMessage("isready");
            } else if (line === "readyok") {
              settled = true;
              clearTimeout(timer);
              w.onmessage = (e2: MessageEvent) => this.onLine(String(e2.data));
              resolve();
            }
            return;
          }
          this.onLine(line);
        };
        w.postMessage("uci");
      } catch (err) {
        fail(err instanceof Error ? err.message : "Unable to start Stockfish.");
      }
    });
    this.ready.catch(() => {
      this.ready = null;
    });
    return this.ready;
  }

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  private onLine(line: string) {
    const job = this.active;
    if (!job) return;
    if (line.startsWith("info ")) {
      if (line.includes("lowerbound") || line.includes("upperbound")) return;
      const tokens = line.split(" ");
      const iDepth = tokens.indexOf("depth");
      const iScore = tokens.indexOf("score");
      const iPv = tokens.indexOf("pv");
      if (iDepth < 0 || iScore < 0 || iPv < 0) return;
      const iMulti = tokens.indexOf("multipv");
      const kind = tokens[iScore + 1];
      const val = parseInt(tokens[iScore + 2], 10);
      if (Number.isNaN(val)) return;
      // UCI scores are relative to the side to move. Normalise to White's perspective.
      const sign = job.fen.split(" ")[1] === "b" ? -1 : 1;
      const score: Score = kind === "mate" ? { mate: val * sign } : { cp: val * sign };
      const mp = iMulti >= 0 ? parseInt(tokens[iMulti + 1], 10) : 1;
      job.lines.set(mp, {
        multipv: mp,
        depth: parseInt(tokens[iDepth + 1], 10),
        score,
        pv: tokens.slice(iPv + 1),
      });
      job.onUpdate?.(this.build(job, null));
    } else if (line.startsWith("bestmove")) {
      const bm = line.split(" ")[1];
      const result = this.build(job, !bm || bm === "(none)" ? null : bm);
      if (job.cacheKey && !job.stopped && result.lines.length > 0) {
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
        cache.set(job.cacheKey, result);
      }
      this.active = null;
      job.resolve(result);
      this.pump();
    }
  }

  private build(job: Job, bestMove: string | null): AnalysisResult {
    const lines = [...job.lines.values()].sort((a, b) => a.multipv - b.multipv);
    return {
      fen: job.fen,
      depth: lines[0]?.depth ?? 0,
      lines,
      bestMove: bestMove ?? lines[0]?.pv[0] ?? null,
      stopped: job.stopped,
    };
  }

  private async pump() {
    if (this.active || this.queue.length === 0 || this.terminated) return;
    const job = this.queue.shift()!;
    this.active = job;
    const { multipv, skill } = job.opts;
    if (multipv !== this.multipv) {
      this.send(`setoption name MultiPV value ${multipv}`);
      this.multipv = multipv;
    }
    if (skill !== this.skill) {
      this.send(`setoption name Skill Level value ${skill}`);
      this.skill = skill;
    }
    this.send(`position fen ${job.fen}`);
    if (job.opts.movetime) this.send(`go movetime ${job.opts.movetime}${job.opts.depth ? ` depth ${job.opts.depth}` : ""}`);
    else this.send(`go depth ${job.opts.depth ?? 12}`);
  }

  /** Analyse a FEN. Resolves when the engine reports `bestmove` (or the job is cancelled). */
  analyze(fen: string, options: AnalyzeOptions = {}, onUpdate?: (r: AnalysisResult) => void): AnalysisHandle {
    const opts = { multipv: 1, skill: 20, ...options };
    const cacheable = options.useCache !== false && !opts.movetime && opts.skill === 20;
    const cacheKey = cacheable ? `${fenKey(fen)}|${opts.depth ?? 12}|${opts.multipv}` : null;
    if (cacheKey) {
      const hit = cache.get(cacheKey);
      if (hit) {
        onUpdate?.(hit);
        return { promise: Promise.resolve(hit), cancel: () => {} };
      }
    }
    let job!: Job;
    const promise = new Promise<AnalysisResult>((resolve, reject) => {
      job = { fen, opts, lines: new Map(), stopped: false, resolve, onUpdate, cacheKey };
      this.init()
        .then(() => {
          if (this.terminated) {
            resolve({ fen, depth: 0, lines: [], bestMove: null, stopped: true });
            return;
          }
          if (job.stopped) {
            resolve(this.build(job, null));
            return;
          }
          this.queue.push(job);
          this.pump();
        })
        .catch(reject);
    });
    const cancel = () => {
      job.stopped = true;
      const qi = this.queue.indexOf(job);
      if (qi >= 0) {
        this.queue.splice(qi, 1);
        job.resolve(this.build(job, null));
      } else if (this.active === job) {
        this.send("stop");
      }
    };
    return { promise, cancel };
  }

  /** Stop the running search and drop everything queued. */
  stopAll() {
    for (const j of this.queue.splice(0)) {
      j.stopped = true;
      j.resolve(this.build(j, null));
    }
    if (this.active) {
      this.active.stopped = true;
      this.send("stop");
    }
  }

  terminate() {
    this.terminated = true;
    this.stopAll();
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }
}

/** Convert a score to a display string such as "+1.52", "-0.30" or "M3". */
export function formatScore(score: Score | null | undefined): string {
  if (!score) return "…";
  if (score.mate !== undefined) {
    if (score.mate === 0) return "M0";
    return `${score.mate > 0 ? "+" : "-"}M${Math.abs(score.mate)}`;
  }
  const v = (score.cp ?? 0) / 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
}

/** Short pawn-unit label for the evaluation bar: "1.5", "-2.0", "M3". */
export function barLabel(score: Score | null | undefined): string {
  if (!score) return "0.0";
  if (score.mate !== undefined) return score.mate === 0 ? "M0" : `M${Math.abs(score.mate)}`;
  return Math.abs((score.cp ?? 0) / 100).toFixed(1);
}

/** White's winning chances in percent (0-100), using the Lichess logistic model fitted on real games. */
export function winChance(score: Score): number {
  if (score.mate !== undefined) {
    // mate === 0 marks a position that is already checkmate; `cp` carries the winner's sign (+1 white won, -1 black won)
    if (score.mate === 0) return (score.cp ?? 0) > 0 ? 100 : (score.cp ?? 0) < 0 ? 0 : 50;
    return score.mate > 0 ? 100 : 0;
  }
  const cp = Math.max(-1000, Math.min(1000, score.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
