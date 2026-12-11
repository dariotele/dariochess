"use client";

import { Chess } from "chess.js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, Flag, Handshake, Loader2, RefreshCw, RotateCcw, Undo2, Cpu } from "lucide-react";
import { Board } from "@/components/Board";
import { EvalBar } from "@/components/EvalBar";
import { MoveList } from "@/components/MoveList";
import { PlayerBar } from "@/components/PlayerBar";
import { ErrorBox, Modal, Spinner, downloadText } from "@/components/ui";
import { useClock } from "@/hooks/useClock";
import { useEngineRef, useLiveEval } from "@/hooks/useEngine";
import { useAuth } from "@/lib/auth-context";
import {
  buildPgn,
  detectGameEnd,
  materialFromFen,
  START_FEN,
  tcLabel,
  terminationMessage,
  toRecord,
  type Color,
  type MoveRecord,
  type TimeControl,
} from "@/lib/chess-utils";
import { formatScore } from "@/lib/engine";
import { useSettings } from "@/lib/settings";
import { playSound, soundForMove } from "@/lib/sound";
import { saveGame } from "@/lib/storage";

export const LEVELS = [
  { id: 1, name: "Beginner", skill: 0, depth: 1, movetime: 60, elo: "~800" },
  { id: 2, name: "Easy", skill: 3, depth: 4, movetime: 150, elo: "~1100" },
  { id: 3, name: "Medium", skill: 8, depth: 8, movetime: 400, elo: "~1500" },
  { id: 4, name: "Hard", skill: 14, depth: 12, movetime: 900, elo: "~1900" },
  { id: 5, name: "Expert", skill: 20, depth: 16, movetime: 1800, elo: "2400+" },
] as const;

export interface LocalConfig {
  mode: "local" | "computer";
  tc: TimeControl | null;
  playerColor: Color;
  level: number;
}

interface End {
  result: "1-0" | "0-1" | "1/2-1/2";
  termination: string;
}

export function LocalGame({ config, onExit }: { config: LocalConfig; onExit: () => void }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { settings } = useSettings();
  const level = LEVELS.find((l) => l.id === config.level) ?? LEVELS[2];
  const computerColor: Color | null = config.mode === "computer" ? (config.playerColor === "w" ? "b" : "w") : null;

  const chessRef = useRef(new Chess());
  const [records, setRecords] = useState<MoveRecord[]>([]);
  const [manualEnd, setManualEnd] = useState<End | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(config.mode === "local" ? settings.orientation === "black" : config.playerColor === "b");
  const [showEval, setShowEval] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [engineRetry, setEngineRetry] = useState(0);
  const [modal, setModal] = useState<"result" | "resign" | "draw" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastNew, setLastNew] = useState(0);
  const getEngine = useEngineRef();

  const fen = records.length ? records[records.length - 1].fenAfter : START_FEN;
  const natural = useMemo(() => detectGameEnd(chessRef.current), [records]); // eslint-disable-line react-hooks/exhaustive-deps
  const end: End | null = manualEnd ?? (natural.over && natural.result !== "*" ? { result: natural.result, termination: natural.termination ?? "" } : null);
  const turn: Color = records.length % 2 === 0 ? "w" : "b";

  const onFlag = useCallback((c: Color) => {
    setManualEnd({ result: c === "w" ? "0-1" : "1-0", termination: "timeout" });
  }, []);
  const clock = useClock(onFlag);
  const clockReset = clock.reset;

  // initialise clocks
  useEffect(() => {
    clockReset(config.tc ? config.tc.base * 1000 : null);
    playSound("start");
  }, [config.tc, clockReset]);

  // clock runs after each side has moved once
  useEffect(() => {
    clock.setRunning(!end && records.length >= 2 ? turn : null);
  }, [records.length, end, turn]); // eslint-disable-line react-hooks/exhaustive-deps

  const viewing = viewPly !== null && viewPly < records.length;
  const shownPly = viewPly === null ? records.length : viewPly;
  const shownFen = shownPly === 0 ? START_FEN : records[shownPly - 1].fenAfter;
  const lastMove = shownPly > 0 ? records[shownPly - 1] : null;

  const applyMove = useCallback(
    (from: string, to: string, promotion?: string) => {
      const chess = chessRef.current;
      let m;
      try {
        m = chess.move({ from, to, promotion });
      } catch {
        playSound("illegal");
        return false;
      }
      const rec = toRecord(m);
      const after = detectGameEnd(chess);
      playSound(soundForMove(m, after.over));
      if (config.tc && records.length >= 2) clock.add(rec.color, config.tc.inc * 1000);
      setRecords((r) => [...r, rec]);
      setViewPly(null);
      setLastNew((n) => n + 1);
      setNotice(null);
      return true;
    },
    [config.tc, records.length, clock],
  );

  // Computer moves
  useEffect(() => {
    if (!computerColor || end || turn !== computerColor || records.length !== chessRef.current.history().length) return;
    let cancelled = false;
    setThinking(true);
    const engine = getEngine();
    const h = engine.analyze(fen, { depth: level.depth, movetime: level.movetime, skill: level.skill, multipv: 1 });
    h.promise
      .then((r) => {
        if (cancelled || r.stopped) return;
        setThinking(false);
        if (!r.bestMove) return;
        applyMove(r.bestMove.slice(0, 2), r.bestMove.slice(2, 4), r.bestMove[4]);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setThinking(false);
          setEngineError(e.message);
        }
      });
    return () => {
      cancelled = true;
      setThinking(false);
      h.cancel();
    };
  }, [fen, turn, end, computerColor, engineRetry]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save when the game ends
  const savedRef = useRef(false);
  const pgn = useMemo(() => {
    const white = config.mode === "computer" ? (config.playerColor === "w" ? (user?.username ?? "You") : `Stockfish (${level.name})`) : "White";
    const black = config.mode === "computer" ? (config.playerColor === "b" ? (user?.username ?? "You") : `Stockfish (${level.name})`) : "Black";
    return {
      white,
      black,
      text: buildPgn({
        white,
        black,
        result: end?.result ?? "*",
        sans: records.map((r) => r.san),
        termination: end?.termination ?? null,
        timeControl: config.tc ? `${config.tc.base}+${config.tc.inc}` : null,
        event: config.mode === "computer" ? "Computer Game" : "Local Game",
      }),
    };
  }, [records, end, config, user, level.name]);

  useEffect(() => {
    if (!end || savedRef.current || authLoading) return;
    savedRef.current = true;
    setModal("result");
    playSound(end.termination === "checkmate" ? "mate" : "end");
    clock.setRunning(null);
    saveGame(
      {
        pgn: pgn.text,
        white: pgn.white,
        black: pgn.black,
        result: end.result,
        termination: end.termination,
        mode: config.mode,
        userColor: config.mode === "computer" ? config.playerColor : null,
        timeControl: config.tc ? tcLabel({ base: config.tc.base, inc: config.tc.inc }) : null,
      },
      !!user,
    )
      .then(setSavedId)
      .catch((e: Error) => setSaveError(e.message));
  }, [end, authLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = useLiveEval(shownFen, showEval && !end);
  const evalScore = showEval ? live.score : null;

  const undo = () => {
    if (end || records.length === 0) return;
    const chess = chessRef.current;
    const n = computerColor && records.length >= 2 && turn !== computerColor ? 2 : computerColor && turn === computerColor ? 1 : 1;
    // with a computer opponent, undo back to the player's turn
    let count = n;
    if (computerColor && turn === config.playerColor) count = Math.min(2, records.length);
    if (computerColor && turn === computerColor) count = 1;
    getEngine().stopAll();
    for (let i = 0; i < count; i++) chess.undo();
    setRecords((r) => r.slice(0, r.length - count));
    setViewPly(null);
  };

  const topColor: Color = flipped ? "w" : "b";
  const botColor: Color = flipped ? "b" : "w";
  const mat = materialFromFen(shownFen);
  const nameOf = (c: Color) =>
    config.mode === "computer"
      ? c === computerColor
        ? `Stockfish · ${level.name}`
        : (user?.username ?? "You")
      : c === "w"
        ? "White"
        : "Black";
  const bar = (c: Color) => (
    <PlayerBar
      name={nameOf(c)}
      subtitle={config.mode === "computer" && c === computerColor ? level.elo : undefined}
      color={c}
      clockMs={config.tc ? clock.times[c] : null}
      active={!end && turn === c}
      captured={c === "w" ? mat.capturedByWhite : mat.capturedByBlack}
      advantage={c === "w" ? Math.max(0, mat.diff) : Math.max(0, -mat.diff)}
    />
  );

  const movable: Color | "both" | null = end || viewing ? null : computerColor ? config.playerColor : "both";

  const offerDraw = async () => {
    setModal(null);
    if (config.mode === "local") {
      setModal("draw");
      return;
    }
    setNotice("Stockfish is considering your draw offer…");
    try {
      const r = await getEngine().analyze(fen, { depth: 12, multipv: 1, useCache: true }).promise;
      const cp = r.lines[0]?.score;
      const engineCp = cp ? (cp.mate !== undefined ? (cp.mate > 0 ? 10000 : -10000) : (cp.cp ?? 0)) * (computerColor === "w" ? 1 : -1) : 0;
      if (engineCp <= -80 && records.length >= 20) {
        setManualEnd({ result: "1/2-1/2", termination: "agreement" });
        setNotice(null);
      } else setNotice(`Stockfish declined the draw offer (it evaluates the position at ${formatScore(cp)}).`);
    } catch {
      setNotice("The engine could not evaluate the draw offer.");
    }
  };

  const goReview = () => {
    if (savedId) router.push(`/review/${savedId}`);
  };

  const nav = (p: number) => setViewPly(Math.max(0, Math.min(records.length, p)) === records.length ? null : Math.max(0, p));

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft") nav(shownPly - 1);
      else if (e.key === "ArrowRight") nav(shownPly + 1);
      else if (e.key === "ArrowUp") nav(0);
      else if (e.key === "ArrowDown") nav(records.length);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <div className="mx-auto w-full max-w-[min(100%,calc(100vh-11rem))] min-w-[280px]">
          {bar(topColor)}
          <div className="my-1.5 flex gap-2">
            {showEval && <EvalBar score={evalScore} orientation={flipped ? "b" : "w"} loading={live.loading && !live.error} />}
            <div className="min-w-0 flex-1">
              <Board
                key={lastNew === -1 ? "x" : "b"}
                fen={shownFen}
                orientation={flipped ? "b" : "w"}
                movable={movable}
                lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
                onMove={(f, t, p) => applyMove(f, t, p)}
                animate={!viewing}
              />
            </div>
          </div>
          {bar(botColor)}
        </div>
      </div>

      <aside className="card flex flex-col gap-3 p-3 lg:max-h-[calc(100vh-7rem)]">
        <div className="flex items-center justify-between px-1">
          <div className="text-sm font-bold">
            {config.mode === "computer" ? (
              <span className="flex items-center gap-1.5"><Cpu size={15} /> vs Stockfish ({level.name})</span>
            ) : (
              "Local game"
            )}
            <span className="ml-2 text-xs font-semibold text-muted">{tcLabel(config.tc)}</span>
          </div>
          {thinking && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <Loader2 size={14} className="animate-spin" /> Thinking…
            </span>
          )}
        </div>
        {engineError && (
          <ErrorBox>
            <div>Stockfish could not start: {engineError}</div>
            <button
              className="btn btn-secondary mt-2 !px-3 !py-1 text-xs"
              onClick={() => {
                setEngineError(null);
                setEngineRetry((n) => n + 1);
              }}
            >
              Retry
            </button>
          </ErrorBox>
        )}
        {live.error && showEval && <ErrorBox>Evaluation unavailable: {live.error}</ErrorBox>}
        {notice && <div className="rounded-lg bg-panel2 px-3 py-2 text-sm">{notice}</div>}
        {end && (
          <div className="rounded-lg bg-accent/15 px-3 py-2 text-sm font-semibold">
            {terminationMessage(end.result, end.termination)} <span className="text-muted">({end.result})</span>
          </div>
        )}

        <MoveList records={records} current={shownPly} onSelect={nav} />

        <div className="flex items-center justify-center gap-1.5">
          <button className="btn btn-secondary !px-3" onClick={() => nav(0)} aria-label="First move"><ChevronsLeft size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(shownPly - 1)} aria-label="Previous move"><ChevronLeft size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(shownPly + 1)} aria-label="Next move"><ChevronRight size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(records.length)} aria-label="Last move"><ChevronsRight size={18} /></button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-secondary" onClick={() => setFlipped((f) => !f)}><RefreshCw size={16} /> Flip board</button>
          <button className="btn btn-secondary" onClick={undo} disabled={!!end || records.length === 0}><Undo2 size={16} /> Undo</button>
          <button className="btn btn-secondary" onClick={() => setModal("resign")} disabled={!!end || records.length === 0}><Flag size={16} /> Resign</button>
          <button className="btn btn-secondary" onClick={offerDraw} disabled={!!end || records.length < 2}><Handshake size={16} /> Offer draw</button>
        </div>
        <label className="flex cursor-pointer items-center justify-between rounded-lg bg-panel2 px-3 py-2 text-sm font-semibold">
          Show engine evaluation
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={showEval} onChange={(e) => setShowEval(e.target.checked)} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-secondary" onClick={() => downloadText("game.pgn", pgn.text)} disabled={records.length === 0}><Download size={16} /> PGN</button>
          <button className="btn btn-secondary" onClick={onExit}><RotateCcw size={16} /> New game</button>
        </div>
      </aside>

      {modal === "result" && end && (
        <Modal title="Game over" onClose={() => setModal(null)}>
          <div className="mb-1 text-3xl font-extrabold">{end.result}</div>
          <p className="mb-4 text-muted">{terminationMessage(end.result, end.termination)}</p>
          {saveError && <ErrorBox>Could not save the game: {saveError}</ErrorBox>}
          {!user && <p className="mb-3 text-xs text-muted">Saved in this browser. <Link href="/register" className="font-bold text-accent underline">Create an account</Link> to keep your history on every device.</p>}
          <div className="grid gap-2">
            <button className="btn btn-primary" onClick={goReview} disabled={!savedId}>
              {savedId ? "Review Game" : <><Spinner /> Saving…</>}
            </button>
            <button className="btn btn-secondary" onClick={onExit}>New game</button>
            <button className="btn btn-secondary" onClick={() => downloadText("game.pgn", pgn.text)}><Download size={16} /> Download PGN</button>
          </div>
        </Modal>
      )}
      {modal === "resign" && (
        <Modal title="Resign this game?" onClose={() => setModal(null)}>
          <p className="mb-4 text-sm text-muted">
            {config.mode === "local" ? `${turn === "w" ? "White" : "Black"} will resign and the opponent wins.` : "You will lose the game."}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            <button
              className="btn btn-danger"
              onClick={() => {
                const loser: Color = config.mode === "computer" ? config.playerColor : turn;
                setManualEnd({ result: loser === "w" ? "0-1" : "1-0", termination: "resignation" });
                setModal(null);
              }}
            >
              Resign
            </button>
          </div>
        </Modal>
      )}
      {modal === "draw" && (
        <Modal title="Draw offered" onClose={() => setModal(null)}>
          <p className="mb-4 text-sm text-muted">{turn === "w" ? "Black" : "White"}, do you accept the draw offer?</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-secondary" onClick={() => setModal(null)}>Decline</button>
            <button
              className="btn btn-primary"
              onClick={() => {
                setManualEnd({ result: "1/2-1/2", termination: "agreement" });
                setModal(null);
              }}
            >
              Accept draw
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
