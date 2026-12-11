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
  /** Worker crash/load failure, when the engine recovered no legal result. */
  error?: string;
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
/** stockfish.js loads the .wasm that sits next to the script, with the same base name. */
export const ENGINE_WASM_PATH = ENGINE_PATH.replace(/\.js$/, ".wasm");

async function readPrefix(reader: ReadableStreamDefaultReader<Uint8Array>, maxBytes: number): Promise<Uint8Array> {
  const prefix = new Uint8Array(maxBytes);
  let length = 0;
  while (length < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value?.length) continue;
    const count = Math.min(value.length, maxBytes - length);
    prefix.set(value.subarray(0, count), length);
    length += count;
    if (count < value.length) break;
  }
  return prefix.slice(0, length);
}

let assetsChecked: Promise<void> | null = null;

/**
 * Verifies that the engine script and its WASM binary are reachable and really are what they claim to be
 * (an HTML 404/SPA-fallback page served with status 200 would otherwise fail much later and more confusingly).
 */
export function checkEngineAssets(): Promise<void> {
  if (assetsChecked) return assetsChecked;
  const check = async () => {
    for (const [url, kind] of [
      [ENGINE_PATH, "engine script"],
      [ENGINE_WASM_PATH, "engine WASM binary"],
    ] as const) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15_000);
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      try {
        const res = await fetch(url, { credentials: "same-origin", signal: controller.signal });
        if (!res.ok) throw new Error(`Stockfish ${kind} not found: HTTP ${res.status} for ${url}. The engine files are missing from the deployment.`);
        const contentType = res.headers.get("content-type") ?? "";
        reader = res.body?.getReader() ?? null;
        const prefixLength = kind === "engine WASM binary" ? 4 : 256;
        const head = reader ? await readPrefix(reader, prefixLength) : new Uint8Array((await res.arrayBuffer()).slice(0, prefixLength));
        if (!head?.length) throw new Error(`Stockfish ${kind} at ${url} is empty.`);
        if (kind === "engine WASM binary") {
          const validWasm = head[0] === 0x00 && head[1] === 0x61 && head[2] === 0x73 && head[3] === 0x6d;
          if (!validWasm) throw new Error(`Stockfish ${kind} at ${url} is not a valid WebAssembly file.`);
        } else {
          const firstText = new TextDecoder().decode(head.slice(0, 256)).trimStart();
          if (/text\/html/i.test(contentType) || /^(?:<!doctype\s+html|<html)/i.test(firstText)) {
            throw new Error(`Stockfish ${kind} at ${url} returned HTML instead of JavaScript.`);
          }
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("Stockfish ")) throw error;
        if (controller.signal.aborted) throw new Error(`Stockfish ${kind} request timed out (${url}).`);
        throw new Error(`Could not download or read the Stockfish ${kind} (${url}). Check your connection.`);
      } finally {
        clearTimeout(timeout);
        void reader?.cancel().catch(() => {});
      }
    }
  };
  assetsChecked = check().catch((e) => {
    assetsChecked = null; // allow a retry
    throw e;
  });
  return assetsChecked;
}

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

  /** Loads the worker and completes the UCI handshake. Rejects (never hangs) if the engine cannot load. */
  init(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const fail = (msg: string) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        // Do not leak a half-started worker; the next init() call starts a fresh one.
        this.worker?.terminate();
        this.worker = null;
        reject(new Error(msg));
      };
      if (typeof Worker === "undefined") {
        fail("Web Workers are not supported in this browser.");
        return;
      }
      // A 404 for the .wasm happens INSIDE the worker as an unhandled promise rejection and is invisible to
      // Worker.onerror, which used to leave the UI loading forever. Verify both files first so we fail fast with a real reason.
      checkEngineAssets()
        .then(() => {
          if (settled) return;
          if (this.terminated) return fail("Stockfish was shut down.");
          const w = new Worker(ENGINE_PATH);
          this.worker = w;
          timer = setTimeout(() => fail("Stockfish took too long to start."), 30_000);
          w.onerror = (e) => fail(`Stockfish failed to load (${e.message || "worker error"}).`);
          w.onmessageerror = () => fail("Stockfish sent an unreadable message.");
          w.onmessage = (ev: MessageEvent) => {
            const line = typeof ev.data === "string" ? ev.data : String(ev.data);
            if (!settled) {
              if (line.startsWith("id name ")) this.engineName = line.slice(8);
              if (line === "uciok") {
                w.postMessage("setoption name Hash value 32");
                w.postMessage("isready");
              } else if (line === "readyok") {
                settled = true;
                if (timer) clearTimeout(timer);
                w.onerror = (error) => this.failActive(`Stockfish worker crashed (${error.message || "worker error"}).`);
                w.onmessageerror = () => this.failActive("Stockfish worker sent an unreadable message.");
                w.onmessage = (e2: MessageEvent) => this.onLine(String(e2.data));
                resolve();
              }
              return;
            }
            this.onLine(line);
          };
          w.postMessage("uci");
        })
        .catch((err) => fail(err instanceof Error ? err.message : "Unable to start Stockfish."));
    });
    this.ready.catch(() => {
      this.ready = null;
    });
    return this.ready;
  }

  /** The worker died mid-search: settle the running job and let the next analyze() create a fresh worker. */
  private failActive(message = "Stockfish worker stopped unexpectedly.") {
    const job = this.active;
    this.active = null;
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.multipv = 1;
    this.skill = 20;
    if (job) {
      job.stopped = true;
      job.resolve({ ...this.build(job, null), error: message });
    }
    for (const queued of this.queue.splice(0)) {
      queued.stopped = true;
      queued.resolve({ ...this.build(queued, null), error: message });
    }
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
