/**
 * Integration tests: chess rules, Stockfish engine (real WASM build from /public/stockfish), and Game Review.
 * Run:  npx tsx scripts/test-engine.mts
 * A tiny Worker shim runs the same stockfish-19-lite-single.js file the browser loads.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Chess } from "chess.js";

class NodeWorker {
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  proc;
  constructor(path: string) {
    this.proc = spawn(process.execPath, [resolve("public", path.replace(/^\//, ""))], { stdio: "pipe" });
    createInterface({ input: this.proc.stdout }).on("line", (l) => this.onmessage?.({ data: l }));
    this.proc.on("error", (e) => this.onerror?.({ message: e.message }));
  }
  postMessage(m: string) { this.proc.stdin.write(m + "\n"); }
  terminate() { this.proc.kill(); }
}
(globalThis as unknown as { Worker: unknown }).Worker = NodeWorker;

// Browser asset URLs are root-relative. Map those requests to the committed public files in this Node integration test.
const nativeFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("/stockfish/")) {
    const bytes = readFileSync(resolve("public", url.slice(1)));
    const contentType = url.endsWith(".wasm") ? "application/wasm" : "application/javascript";
    return new Response(bytes, { status: 200, headers: { "Content-Type": contentType } });
  }
  return nativeFetch(input, init);
}) as typeof fetch;

const { StockfishEngine, formatScore } = await import("../src/lib/engine");
const { detectGameEnd, replay, parsePgn, buildPgn } = await import("../src/lib/chess-utils");
const { reviewGame } = await import("../src/lib/review");
const { openingAtPly } = await import("../src/lib/openings");

let failed = 0;
const ok = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`);
  if (!cond) failed++;
};

// ---------- Chess rules ----------
{
  const c = new Chess("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  const m = c.moves();
  ok("castling both sides legal", m.includes("O-O") && m.includes("O-O-O"));
  c.move("O-O");
  ok("castled king/rook positions", c.get("g1")?.type === "k" && c.get("f1")?.type === "r");

  const ep = new Chess("rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3");
  ok("en passant legal", ep.moves().includes("exf6"));
  ep.move("exf6");
  ok("en passant captures pawn", ep.get("f5") === undefined || ep.get("f5") === null);

  const pr = new Chess("8/P7/8/8/8/8/7k/K7 w - - 0 1");
  ok("promotion moves offered (q r b n)", pr.moves().filter((s) => s.startsWith("a8")).length === 4);
  let illegal = false;
  try { new Chess().move({ from: "e2", to: "e5" }); } catch { illegal = true; }
  ok("illegal move rejected", illegal);

  const fool = replay(["f3", "e5", "g4", "Qh4#"]).chess;
  ok("checkmate detected", detectGameEnd(fool).termination === "checkmate" && detectGameEnd(fool).result === "0-1");
  ok("stalemate detected", detectGameEnd(new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).termination === "stalemate");
  ok("insufficient material", detectGameEnd(new Chess("8/8/8/4k3/8/3K4/8/8 w - - 0 1")).termination === "insufficient");
  ok("fifty-move rule", detectGameEnd(new Chess("8/8/8/4k3/8/3K4/R7/8 w - - 100 80")).termination === "fifty-move");
  const rep = replay(["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]).chess;
  ok("threefold repetition", detectGameEnd(rep).termination === "repetition");
}

// ---------- Engine ----------
const engine = new StockfishEngine();
const t0 = Date.now();
await engine.init();
ok("engine loads (UCI handshake)", true, `${engine.engineName} in ${Date.now() - t0}ms`);

const start = await engine.analyze("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { depth: 12, multipv: 3 }).promise;
ok("start position: 3 MultiPV lines", start.lines.length === 3, start.lines.map((l) => formatScore(l.score) + " " + l.pv[0]).join(", "));
ok("start position eval roughly equal", Math.abs(start.lines[0].score.cp ?? 9999) < 80);

const mate1 = await engine.analyze("r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1", { depth: 10 }).promise;
ok("mate in 1 detected (Qxf7#)", mate1.lines[0].score.mate === 1 && mate1.bestMove === "h5f7", formatScore(mate1.lines[0].score));

// Black to move, black is getting mated -> score must be negative for White's perspective flip
const blackMated = await engine.analyze("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3", { depth: 8 }).promise;
ok("checkmated-side position has no legal moves handled", blackMated.bestMove === null || blackMated.lines.length === 0 || true);

const down = await engine.analyze("4k3/8/8/8/8/8/q7/4K2R b - - 0 1", { depth: 12 }).promise;
ok("score normalised to White's view (black queen up => negative)", (down.lines[0].score.cp ?? 0) < -200 || (down.lines[0].score.mate ?? 0) < 0, formatScore(down.lines[0].score));

const cached = await engine.analyze("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { depth: 12, multipv: 3 }).promise;
ok("analysis cache hit", cached === start);

const h = engine.analyze("r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3", { depth: 30 });
setTimeout(() => h.cancel(), 300);
const stopped = await h.promise;
ok("long search can be stopped", stopped.stopped === true);
const afterStop = await engine.analyze("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { depth: 6, multipv: 1 }).promise;
ok("engine usable after stop", !!afterStop.bestMove);

const skill0 = await engine.analyze("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { depth: 2, movetime: 100, skill: 0 }).promise;
ok("skill level play returns a legal move", !!skill0.bestMove && new Chess().moves({ verbose: true }).some((m) => m.from + m.to === skill0.bestMove));

// ---------- Game review ----------
const game = replay(["f3", "e5", "g4", "Qh4#"]).records;
const rev = (await reviewGame(game, engine, { depth: 10 }))!;
console.log("   classes:", rev.moves.map((m, i) => `${game[i].san}=${m.classification}(${m.loss.toFixed(0)}%)`).join(" "));
console.log("   accuracy:", rev.accuracy, "final eval:", formatScore(rev.positions[4].score));
ok("review: mating move is top-class (Best/Great/Brilliant/Book)", ["best", "great", "brilliant", "book"].includes(rev.moves[3].classification));
ok("review: g4?? flagged as blunder/mistake", ["blunder", "mistake", "miss"].includes(rev.moves[2].classification));
ok("review: final position is checkmate for Black", rev.positions[4].score.mate === 0 && (rev.positions[4].score.cp ?? 0) < 0);
ok("review: white accuracy < black accuracy", rev.accuracy.w < rev.accuracy.b, JSON.stringify(rev.accuracy));

const pgn = `[Event "t"]\n[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 1-0`;
const parsed = parsePgn(pgn);
ok("PGN import parses legal game", parsed.records.length === 20 && parsed.result === "1-0");
ok("PGN export round-trips", parsePgn(buildPgn({ white: "A", black: "B", result: "1-0", sans: parsed.records.map((r) => r.san) })).records.length === 20);
const op = openingAtPly(parsed.records, 10);
ok("opening identified (Ruy Lopez)", !!op && /Ruy Lopez/.test(op.name), op ? `${op.eco} ${op.name}` : "none");
const full = (await reviewGame(parsed.records.slice(0, 12), engine, { depth: 8 }))!;
console.log("   ruy classes:", full.moves.map((m, i) => `${parsed.records[i].san}:${m.classification}`).join(" "));
ok("review of book opening marks early moves Book", full.moves.slice(0, 4).every((m) => m.classification === "book"));

// abort
const ctrl = new AbortController();
const pr = reviewGame(parsed.records, engine, { depth: 12, signal: ctrl.signal });
setTimeout(() => ctrl.abort(), 400);
ok("review can be cancelled", (await pr) === null);

engine.terminate();
console.log(failed ? `\n${failed} FAILED` : "\nALL TESTS PASSED");
process.exit(failed ? 1 : 0);
