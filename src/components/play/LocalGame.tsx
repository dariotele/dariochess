"use client";

import { Chess } from "chess.js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, Flag, Handshake, Loader2, RefreshCw, RotateCcw, Undo2, Redo2, Cpu } from "lucide-react";
import { Board } from "@/components/Board";
import { EvalBar } from "@/components/EvalBar";
import { MoveList } from "@/components/MoveList";
import { PlayerBar } from "@/components/PlayerBar";
import { ErrorBox, Modal, Spinner, downloadText } from "@/components/ui";
import { useClock } from "@/hooks/useClock";
import { useEngineRef, useLiveEval } from "@/hooks/useEngine";
import { COMPUTER_PRESENTATION_DELAY_MS, scheduleComputerMovePresentation } from "@/lib/computer-delay";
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
import { useSettings, type Settings } from "@/lib/settings";
import { redoHistory, undoHistory } from "@/lib/local-history";
import { localPresentation } from "@/lib/local-presentation";
import { playSound, soundForMove } from "@/lib/sound";
import { saveGame } from "@/lib/storage";

export { COMPUTER_PRESENTATION_DELAY_MS };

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
  localPresentationMode?: Settings["localPresentationMode"];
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
  const presentationMode = config.mode === "local" ? config.localPresentationMode ?? settings.localPresentationMode : "standard";
  const autoTurnFlip = config.mode === "local" && presentationMode === "auto-turn";
  const twoSided = config.mode === "local" && presentationMode === "two-sided";

  const chessRef = useRef(new Chess());
  const [records, setRecords] = useState<MoveRecord[]>([]);
  const [redoStack, setRedoStackState] = useState<MoveRecord[]>([]);
  const redoStackRef = useRef<MoveRecord[]>([]);
  const [naturalEnd, setNaturalEnd] = useState<End | null>(null);
  const [manualEnd, setManualEnd] = useState<End | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(config.mode === "computer" ? config.playerColor === "b" : settings.orientation === "black");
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
  const pendingDelayRef = useRef<(() => void) | null>(null);
  const computerGenerationRef = useRef(0);
  const gameSessionRef = useRef<string | null>(null);
  const savedRef = useRef(false);

  const setRedoStack = useCallback((next: MoveRecord[]) => {
    redoStackRef.current = next;
    setRedoStackState(next);
  }, []);
  const invalidateComputerTurn = useCallback(() => {
    computerGenerationRef.current++;
    pendingDelayRef.current?.();
    pendingDelayRef.current = null;
    getEngine().stopAll();
    setThinking(false);
  }, [getEngine]);

  const fen = records.length ? records[records.length - 1].fenAfter : START_FEN;
  const end: End | null = manualEnd ?? naturalEnd;
  const turn: Color = records.length % 2 === 0 ? "w" : "b";

  const onFlag = useCallback((c: Color) => {
    invalidateComputerTurn();
    setManualEnd({ result: c === "w" ? "0-1" : "1-0", termination: "timeout" });
  }, [invalidateComputerTurn]);
  const clock = useClock(onFlag);
  const clockReset = clock.reset;
  const clockAdd = clock.add;
  const clockSetRunning = clock.setRunning;

  useEffect(() => {
    if (!gameSessionRef.current) gameSessionRef.current = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }, []);

  // initialise clocks
  useEffect(() => {
    clockReset(config.tc ? config.tc.base * 1000 : null);
    playSound("start", { eventId: `local-start-${gameSessionRef.current}` });
  }, [config.tc, clockReset]);

  // clock runs after each side has moved once
  useEffect(() => {
    clockSetRunning(!end && records.length >= 2 ? turn : null);
  }, [records.length, end, turn, clockSetRunning]);

  const viewing = viewPly !== null && viewPly < records.length;
  const shownPly = viewPly === null ? records.length : viewPly;
  const shownFen = shownPly === 0 ? START_FEN : records[shownPly - 1].fenAfter;
  const lastMove = shownPly > 0 ? records[shownPly - 1] : null;

  const applyMove = useCallback(
    (from: string, to: string, promotion?: string, expectedFen?: string) => {
      const chess = chessRef.current;
      if (expectedFen && chess.fen() !== expectedFen) return false;
      const plyBefore = chess.history().length;
      let m;
      try {
        m = chess.move({ from, to, promotion });
      } catch {
        playSound("illegal", { eventId: `illegal-${gameSessionRef.current}-${Date.now()}` });
        return false;
      }
      const rec = toRecord(m);
      const after = detectGameEnd(chess);
      playSound(soundForMove(m, after.over), { eventId: `local-move-${gameSessionRef.current}-${plyBefore}-${rec.uci}` });
      setNaturalEnd(after.over && after.result !== "*" ? { result: after.result, termination: after.termination ?? "" } : null);
      if (config.tc && plyBefore >= 2) clockAdd(rec.color, config.tc.inc * 1000);
      setRedoStack([]);
      setRecords((current) => [...current, rec]);
      setViewPly(null);
      setLastNew((n) => n + 1);
      setNotice(null);
      return true;
    },
    [clockAdd, config.tc, setRedoStack],
  );

  // Stockfish calculates as soon as its turn begins. The move is presented exactly one
  // second after the result arrives; the delay never slows down the worker's search.
  useEffect(() => {
    if (!computerColor || end || turn !== computerColor || records.length !== chessRef.current.history().length) return;
    let cancelled = false;
    let cancelDelay: (() => void) | null = null;
    const positionFen = fen;
    const generation = ++computerGenerationRef.current;
    setThinking(true);
    const engine = getEngine();
    const handle = engine.analyze(positionFen, { depth: level.depth, movetime: level.movetime, skill: level.skill, multipv: 1 });
    handle.promise
      .then((result) => {
        if (cancelled || generation !== computerGenerationRef.current) return;
        if (result.error) {
          setThinking(false);
          setEngineError(result.error);
          return;
        }
        if (result.stopped || !result.bestMove) {
          setThinking(false);
          return;
        }
        const bestMove = result.bestMove;
        cancelDelay = scheduleComputerMovePresentation(
          () => {
            pendingDelayRef.current = null;
            setThinking(false);
            applyMove(bestMove.slice(0, 2), bestMove.slice(2, 4), bestMove[4], positionFen);
          },
          () => {
            const current = chessRef.current;
            return !cancelled && generation === computerGenerationRef.current && current.fen() === positionFen && current.turn() === computerColor && !detectGameEnd(current).over;
          },
          COMPUTER_PRESENTATION_DELAY_MS,
        );
        pendingDelayRef.current = cancelDelay;
      })
      .catch((error: Error) => {
        if (!cancelled && generation === computerGenerationRef.current) {
          setThinking(false);
          setEngineError(error.message);
        }
      });
    return () => {
      cancelled = true;
      cancelDelay?.();
      if (pendingDelayRef.current === cancelDelay) pendingDelayRef.current = null;
      handle.cancel();
    };
  }, [applyMove, computerColor, end, engineRetry, fen, getEngine, level, records.length, turn]);

  // Save when the game ends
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
    invalidateComputerTurn();
    setModal("result");
    const endSound = end.termination === "checkmate" ? null : end.termination === "resignation" ? "resign" : end.result === "1/2-1/2" ? "draw" : "end";
    if (endSound) playSound(endSound, { eventId: `local-end-${gameSessionRef.current}` });
    clockSetRunning(null);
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
  }, [authLoading, clockSetRunning, config.mode, config.playerColor, config.tc, end, invalidateComputerTurn, pgn, user]);

  const live = useLiveEval(shownFen, showEval && !end);
  const evalScore = showEval ? live.score : null;

  const undo = () => {
    invalidateComputerTurn();
    if (manualEnd) {
      setManualEnd(null);
      setModal(null);
      setNotice(null);
      savedRef.current = false;
      setSavedId(null);
      return;
    }
    if (records.length === 0) return;
    const count = computerColor && turn === config.playerColor ? Math.min(2, records.length) : 1;
    const change = undoHistory(chessRef.current, records, redoStackRef.current, count);
    if (!change.changed.length) return;
    setRecords(change.records);
    setRedoStack(change.redo);
    const afterUndo = detectGameEnd(chessRef.current);
    setNaturalEnd(afterUndo.over && afterUndo.result !== "*" ? { result: afterUndo.result, termination: afterUndo.termination ?? "" } : null);
    setManualEnd(null);
    setViewPly(null);
    setModal(null);
    setNotice(null);
    savedRef.current = false;
    setSavedId(null);
    setSaveError(null);
    setLastNew((n) => n + 1);
  };

  const redo = () => {
    invalidateComputerTurn();
    if (!redoStackRef.current.length) return;
    const nextMoves = redoStackRef.current;
    const redoComputerReply = computerColor !== null && nextMoves.length >= 2 && nextMoves[0].color === config.playerColor && nextMoves[1].color === computerColor;
    const change = redoHistory(chessRef.current, records, nextMoves, redoComputerReply ? 2 : 1);
    if (!change.changed.length) return;
    setRecords(change.records);
    setRedoStack(change.redo);
    const afterRedo = detectGameEnd(chessRef.current);
    setNaturalEnd(afterRedo.over && afterRedo.result !== "*" ? { result: afterRedo.result, termination: afterRedo.termination ?? "" } : null);
    setManualEnd(null);
    setViewPly(null);
    setModal(null);
    setNotice(null);
    savedRef.current = false;
    setSavedId(null);
    setSaveError(null);
    setLastNew((n) => n + 1);
  };

  const resetGame = () => {
    invalidateComputerTurn();
    chessRef.current = new Chess();
    setRecords([]);
    setRedoStack([]);
    setNaturalEnd(null);
    setManualEnd(null);
    setViewPly(null);
    setModal(null);
    setNotice(null);
    setSavedId(null);
    setSaveError(null);
    setEngineError(null);
    savedRef.current = false;
    gameSessionRef.current = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    clockReset(config.tc ? config.tc.base * 1000 : null);
    clockSetRunning(null);
    playSound("start", { eventId: `local-start-${gameSessionRef.current}` });
    setLastNew((n) => n + 1);
  };

  const presentation = config.mode === "computer"
    ? { boardOrientation: flipped ? "b" as Color : "w" as Color, topColor: flipped ? "w" as Color : "b" as Color, bottomColor: flipped ? "b" as Color : "w" as Color, topPanelRotation: 0 as const, automaticFlip: false }
    : localPresentation(presentationMode, turn, flipped);
  const displayedOrientation = presentation.boardOrientation;
  const topColor = presentation.topColor;
  const botColor = presentation.bottomColor;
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

  const movable: Color | "both" | null = end || viewing || thinking ? null : computerColor ? config.playerColor : "both";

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

  const nav = useCallback((p: number) => setViewPly(Math.max(0, Math.min(records.length, p)) === records.length ? null : Math.max(0, p)), [records.length]);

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
  }, [nav, records.length, shownPly]);

  const exitGame = () => {
    invalidateComputerTurn();
    onExit();
  };

  const playerActions = () => (
    <div className="two-sided-actions grid grid-cols-3 gap-1.5">
      <button className="btn btn-secondary !px-2 text-xs" onClick={undo} disabled={records.length === 0 && !manualEnd} aria-label="Undo last move"><Undo2 size={15} /> <span>Undo</span></button>
      <button className="btn btn-secondary !px-2 text-xs" onClick={redo} disabled={redoStack.length === 0} aria-label="Redo move"><Redo2 size={15} /> <span>Redo</span></button>
      <button className="btn btn-secondary !px-2 text-xs" onClick={offerDraw} disabled={!!end || records.length < 2} aria-label="Offer draw"><Handshake size={15} /> <span>Draw</span></button>
      <button className="btn btn-secondary !px-2 text-xs" onClick={() => setModal("resign")} disabled={!!end || records.length === 0} aria-label="Resign"><Flag size={15} /> <span>Resign</span></button>
      <button className="btn btn-secondary !px-2 text-xs" onClick={resetGame} aria-label="Reset game"><RotateCcw size={15} /> <span>Reset</span></button>
      <button className="btn btn-secondary !px-2 text-xs" onClick={exitGame} aria-label="Start a new game"><Download size={15} /> <span>New</span></button>
    </div>
  );

  const gameTitle = config.mode === "computer" ? `vs Stockfish · ${level.name}` : "Local 2 Player";
  const gameStatus = end
    ? <div className="rounded-lg bg-accent/15 px-3 py-2 text-sm font-semibold">{terminationMessage(end.result, end.termination)} <span className="text-muted">({end.result})</span></div>
    : <div className="rounded-lg bg-panel2 px-3 py-2 text-sm">{turn === "w" ? "White" : "Black"} to move{thinking ? " · Stockfish is thinking…" : ""}</div>;
  const playerBoard = twoSided ? (
    <div className="two-sided-layout mx-auto flex w-full max-w-4xl flex-col gap-2">
      <section className="two-sided-player two-sided-black card space-y-2 p-2 sm:p-3" aria-label="Black player's side">
        <div className="two-sided-rotate space-y-2">
          <div className="two-sided-label text-center text-xs font-extrabold uppercase tracking-widest text-muted">Black · facing this side</div>
          {bar("b")}
          {playerActions()}
        </div>
      </section>
      <div className="two-sided-shared-board mx-auto w-full max-w-[min(100%,calc(100dvh-20rem))] min-w-0">
        <div className="two-sided-board-label mb-1 text-center text-xs font-semibold text-muted">One shared board · White is at the bottom of this screen</div>
        {showEval && <EvalBar score={evalScore} orientation="w" loading={live.loading && !live.error} />}
        <Board
          fen={shownFen}
          orientation="w"
          faceBlackPieces
          movable={movable}
          lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
          onMove={(from, to, promotion) => applyMove(from, to, promotion)}
          onIllegalMove={() => playSound("illegal")}
          animate={!viewing}
        />
      </div>
      <section className="two-sided-player two-sided-white card space-y-2 p-2 sm:p-3" aria-label="White player's side">
        <div className="space-y-2">
          <div className="two-sided-label text-center text-xs font-extrabold uppercase tracking-widest text-muted">White · facing this side</div>
          {bar("w")}
          {playerActions()}
        </div>
      </section>
      <p className="two-sided-hint px-1 text-center text-xs text-muted">Place the phone or tablet between the players. The top controls face Black; the bottom controls face White. Both sides play on this single shared position.</p>
    </div>
  ) : (
    <div className="game-board-layout mx-auto w-full max-w-[min(100%,calc(100dvh-16.5rem))] min-w-0">
      <div className="game-player-top">{bar(topColor)}</div>
      <div className="game-board-center my-1.5 flex gap-2">
        {showEval && <EvalBar score={evalScore} orientation={displayedOrientation} loading={live.loading && !live.error} />}
        <div className="min-w-0 flex-1">
          <div key={autoTurnFlip ? displayedOrientation : "standard"} className={autoTurnFlip && lastNew > 0 ? "board-flip-animate" : ""}>
            <Board
              fen={shownFen}
              orientation={displayedOrientation}
              movable={movable}
              lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
              onMove={(from, to, promotion) => applyMove(from, to, promotion)}
              onIllegalMove={() => playSound("illegal")}
              animate={!viewing}
            />
          </div>
        </div>
      </div>
      <div className="game-player-bottom">{bar(botColor)}</div>
    </div>
  );

  return (
    <div className={`mx-auto grid max-w-6xl gap-4 ${twoSided ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_340px]"}`}>
      <div className="min-w-0">
        <div className={`game-heading mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-panel2 px-3 py-2 ${twoSided ? "two-sided-heading" : ""}`}>
          <div className="text-sm font-bold">
            {config.mode === "computer" && <Cpu size={15} className="mr-1 inline" />}
            {gameTitle}<span className="ml-2 text-xs font-semibold text-muted">{tcLabel(config.tc)}</span>
            {config.mode === "local" && <span className="ml-2 text-xs font-semibold text-muted">· {presentationMode === "standard" ? "Standard" : presentationMode === "auto-turn" ? "Auto-flip" : "Two-sided"}</span>}
          </div>
          {thinking && <span className="flex items-center gap-1.5 text-xs font-semibold text-muted" role="status"><Loader2 size={14} className="animate-spin" /> Thinking…</span>}
        </div>
        {playerBoard}
      </div>

      <aside className={`card flex flex-col gap-3 p-3 ${twoSided ? "" : "lg:max-h-[calc(100dvh-7rem)]"}`}>
        <div className="flex items-center justify-between px-1">
          <div className="text-sm font-bold">{gameTitle}<span className="ml-2 text-xs font-semibold text-muted">{tcLabel(config.tc)}</span></div>
          {thinking && <span className="flex items-center gap-1.5 text-xs font-semibold text-muted" role="status"><Loader2 size={14} className="animate-spin" /> Thinking…</span>}
        </div>
        {engineError && (
          <ErrorBox>
            <div>Stockfish could not start or stopped unexpectedly: {engineError}</div>
            <button className="btn btn-secondary mt-2 !px-3 !py-1 text-xs" onClick={() => { setEngineError(null); setEngineRetry((n) => n + 1); }}>
              Retry engine
            </button>
          </ErrorBox>
        )}
        {live.error && showEval && <ErrorBox>Evaluation unavailable: {live.error}</ErrorBox>}
        {notice && <div className="rounded-lg bg-panel2 px-3 py-2 text-sm">{notice}</div>}
        {gameStatus}

        {twoSided ? (
          <details className="rounded-lg bg-panel2 p-3">
            <summary className="cursor-pointer font-semibold">Move history ({records.length})</summary>
            <div className="mt-3"><MoveList records={records} current={shownPly} onSelect={nav} /></div>
          </details>
        ) : (
          <MoveList records={records} current={shownPly} onSelect={nav} />
        )}

        <div className="flex items-center justify-center gap-1.5">
          <button className="btn btn-secondary !px-3" onClick={() => nav(0)} aria-label="First move"><ChevronsLeft size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(shownPly - 1)} aria-label="Previous move"><ChevronLeft size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(shownPly + 1)} aria-label="Next move"><ChevronRight size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(records.length)} aria-label="Last move"><ChevronsRight size={18} /></button>
        </div>

        {!twoSided && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {!autoTurnFlip && <button className="btn btn-secondary" onClick={() => setFlipped((value) => !value)}><RefreshCw size={16} /> Flip board</button>}
              <button className="btn btn-secondary" onClick={undo} disabled={records.length === 0 && !manualEnd}><Undo2 size={16} /> Undo</button>
              <button className="btn btn-secondary" onClick={redo} disabled={redoStack.length === 0}><Redo2 size={16} /> Redo</button>
              <button className="btn btn-secondary" onClick={() => setModal("resign")} disabled={!!end || records.length === 0}><Flag size={16} /> Resign</button>
              <button className="btn btn-secondary" onClick={offerDraw} disabled={!!end || records.length < 2}><Handshake size={16} /> Offer draw</button>
              <button className="btn btn-secondary" onClick={resetGame}><RotateCcw size={16} /> Reset</button>
            </div>
          </>
        )}
        <label className="flex cursor-pointer items-center justify-between rounded-lg bg-panel2 px-3 py-2 text-sm font-semibold">
          Show engine evaluation
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={showEval} onChange={(event) => setShowEval(event.target.checked)} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-secondary" onClick={() => downloadText("game.pgn", pgn.text)} disabled={records.length === 0}><Download size={16} /> PGN</button>
          <button className="btn btn-secondary" onClick={exitGame}><RotateCcw size={16} /> New game</button>
        </div>
      </aside>

      {modal === "result" && end && (
        <Modal title="Game over" onClose={() => setModal(null)}>
          <div className="mb-1 text-3xl font-extrabold">{end.result}</div>
          <p className="mb-4 text-muted">{terminationMessage(end.result, end.termination)}</p>
          {saveError && <ErrorBox>Could not save the game: {saveError}</ErrorBox>}
          {!user && <p className="mb-3 text-xs text-muted">Saved in this browser. <Link href="/register" className="font-bold text-accent underline">Create an account</Link> to keep your history on every device.</p>}
          <div className="grid gap-2">
            <button className="btn btn-primary" onClick={goReview} disabled={!savedId}>{savedId ? "Review Game" : <><Spinner /> Saving…</>}</button>
            <button className="btn btn-secondary" onClick={resetGame}>Play again</button>
            <button className="btn btn-secondary" onClick={exitGame}>New game</button>
            <button className="btn btn-secondary" onClick={() => downloadText("game.pgn", pgn.text)}><Download size={16} /> Download PGN</button>
          </div>
        </Modal>
      )}
      {modal === "resign" && (
        <Modal title="Resign this game?" onClose={() => setModal(null)}>
          <p className="mb-4 text-sm text-muted">{config.mode === "local" ? `${turn === "w" ? "White" : "Black"} will resign and the opponent wins.` : "You will lose the game."}</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn btn-danger" onClick={() => {
              invalidateComputerTurn();
              const loser: Color = config.mode === "computer" ? config.playerColor : turn;
              setManualEnd({ result: loser === "w" ? "0-1" : "1-0", termination: "resignation" });
              setModal(null);
            }}>Resign</button>
          </div>
        </Modal>
      )}
      {modal === "draw" && (
        <Modal title="Draw offered" onClose={() => setModal(null)}>
          <p className="mb-4 text-sm text-muted">{turn === "w" ? "Black" : "White"}, do you accept the draw offer?</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-secondary" onClick={() => setModal(null)}>Decline</button>
            <button className="btn btn-primary" onClick={() => {
              invalidateComputerTurn();
              setManualEnd({ result: "1/2-1/2", termination: "agreement" });
              setModal(null);
            }}>Accept draw</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
