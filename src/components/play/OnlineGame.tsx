"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Copy, Download, Flag, Handshake, RefreshCw, Share2, WifiOff, X, RotateCcw } from "lucide-react";
import { Board } from "@/components/Board";
import { MoveList } from "@/components/MoveList";
import { PlayerBar } from "@/components/PlayerBar";
import { ErrorBox, Modal, Spinner, downloadText } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { buildPgn, detectGameEnd, materialFromFen, replay, START_FEN, tcLabel, terminationMessage, type Color } from "@/lib/chess-utils";
import { useSettings } from "@/lib/settings";
import { acceptGameSnapshot } from "@/lib/online-sync";
import { resolvePremove, type Premove, type Promotion } from "@/lib/premove";
import { playSound, soundForMove } from "@/lib/sound";
import type { GameView } from "@/server/games";

export function OnlineGame({ id }: { id: string }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { settings } = useSettings();
  const [game, setGame] = useState<GameView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [optimistic, setOptimistic] = useState<string[] | null>(null);
  const [premove, setPremove] = useState<Premove | null>(null);
  const premoveRef = useRef<Premove | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(settings.orientation === "black");
  const [modal, setModal] = useState<"resign" | "result" | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [serverOffset, setServerOffset] = useState(0);
  const [savedId, setSavedId] = useState<string | null>(null);
  const joinTried = useRef(false);
  const prevLen = useRef<number | null>(null);
  const startSoundPlayed = useRef<string | null>(null);
  const shownResult = useRef(false);
  const busy = useRef(false);

  // Sequence requests at dispatch, not completion: a slow poll must not undo a move
  // or an action that was already acknowledged by the server.
  const requestSequence = useRef(0);
  const accepted = useRef<{ view: GameView; sequence: number } | null>(null);
  const requestView = useCallback(async (url: string, init?: RequestInit & { json?: unknown }) => {
    const sequence = ++requestSequence.current;
    const sent = Date.now();
    const view = await api<GameView>(url, init);
    const received = Date.now();
    const previous = accepted.current;
    if (!acceptGameSnapshot(
      previous && { ...previous.view, sequence: previous.sequence },
      { ...view, sequence },
    )) return;
    accepted.current = { view, sequence };
    // Midpoint estimate limits systematic error from response transit time.
    setServerOffset(view.serverNow - (sent + received) / 2);
    setGame(view);
    setOptimistic((o) => (o && view.moves.length >= o.length ? null : o));
    setOffline(false);
  }, []);

  // Poll the server (acts as heartbeat for presence & the source of truth for moves, clocks and results)
  useEffect(() => {
    if (authLoading) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let polling = false;
    const poll = async () => {
      if (polling || stop) return;
      polling = true;
      try {
        if (!busy.current) await requestView(`/api/games/${id}`);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 400)) {
          if (!stop) setFatal(e.message);
          polling = false;
          return;
        }
        if (!stop) setOffline(true);
      }
      polling = false;
      if (!stop) timer = setTimeout(poll, document.hidden ? 3000 : 400);
    };
    void poll();
    const onVis = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onVis);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onVis);
    };
  }, [id, authLoading, requestView]);

  // Auto-join via invitation link
  useEffect(() => {
    if (!game || !user || joinTried.current) return;
    if (game.status === "waiting" && !game.color) {
      joinTried.current = true;
      requestView(`/api/games/${id}/join`, { method: "POST" })
        .catch((e: Error) => setError(e.message));
    }
  }, [game, user, id, requestView]);

  // Redirect to rematch
  useEffect(() => {
    if (game?.rematchGameId) router.push(`/game/${game.rematchGameId}`);
  }, [game?.rematchGameId, router]);

  // local ticking for clocks
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);

  const moves = useMemo(() => optimistic ?? game?.moves ?? [], [game?.moves, optimistic]);
  const { records } = useMemo(() => {
    try {
      return replay(moves);
    } catch {
      return { records: [], chess: null };
    }
  }, [moves]);

  // Sounds on new moves
  useEffect(() => {
    if (!game) return;
    if (game.status === "active" && startSoundPlayed.current !== id) {
      startSoundPlayed.current = id;
      playSound("start", { eventId: `online-start-${id}` });
    }
    if (prevLen.current === null) {
      prevLen.current = records.length;
      return;
    }
    if (records.length > prevLen.current) {
      const last = records[records.length - 1];
      const over = game.status === "finished" && game.termination === "checkmate";
      playSound(soundForMove({ san: last.san, captured: last.captured }, over), { eventId: `online-move-${id}-${records.length}` });
    }
    prevLen.current = records.length;
  }, [id, records, game]);

  // Result modal
  useEffect(() => {
    if (game?.status === "finished" && !shownResult.current) {
      shownResult.current = true;
      if (game.termination !== "checkmate") {
        const sound = game.termination === "resignation" ? "resign" : game.result === "1/2-1/2" ? "draw" : "end";
        playSound(sound, { eventId: `online-end-${id}-${game.result}` });
      }
      if (game.color) {
        // The server's finished-game event must open the result dialog even when it arrives by polling.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setModal("result");
        api<{ id: string | null }>(`/api/saved?online=${id}`)
          .then((r) => setSavedId(r.id))
          .catch(() => {});
      }
    }
  }, [game, id]);

  const myColor = game?.color ?? null;
  const orientation: Color = (myColor ?? "w") === "w" ? (flipped ? "b" : "w") : flipped ? "w" : "b";
  const fen = records.length ? records[records.length - 1].fenAfter : START_FEN;
  const viewing = viewPly !== null && viewPly < records.length;
  const shownPly = viewPly === null ? records.length : viewPly;
  const shownFen = shownPly === 0 ? START_FEN : records[shownPly - 1].fenAfter;
  const lastMove = shownPly > 0 ? records[shownPly - 1] : null;
  const turn: Color = records.length % 2 === 0 ? "w" : "b";

  const clockFor = (c: Color) => {
    if (!game) return null;
    const base = c === "w" ? game.whiteTimeMs : game.blackTimeMs;
    if (game.status === "active" && game.moves.length >= 2 && game.lastMoveAt && game.turn === c) {
      return Math.max(0, base - (now + serverOffset - game.lastMoveAt));
    }
    return Math.max(0, base);
  };

  const sendMove = useCallback(async (from: string, to: string, promotion?: string) => {
    if (!game || !myColor || busy.current) return;
    let san: string;
    try {
      const { chess } = replay(game.moves);
      san = chess.move({ from, to, promotion }).san;
    } catch {
      playSound("illegal");
      return;
    }
    const ply = game.moves.length;
    setOptimistic([...game.moves, san]);
    setViewPly(null);
    setError(null);
    busy.current = true;
    try {
      await requestView(`/api/games/${id}/move`, { method: "POST", json: { from, to, promotion, ply } });
    } catch (e) {
      setOptimistic(null);
      setError((e as Error).message);
      try {
        await requestView(`/api/games/${id}`);
      } catch {
        /* next poll will retry */
      }
    } finally {
      busy.current = false;
    }
  }, [game, myColor, id, requestView]);

  const clearPremove = useCallback((message?: string) => {
    premoveRef.current = null;
    setPremove(null);
    if (message) setError(message);
  }, []);

  const queuePremove = useCallback((from: string, to: string, promotion?: Promotion) => {
    // An accepted response may have arrived after the board was rendered.
    // Do not queue against a position the client already knows is stale.
    if (!game || !myColor || game.status !== "active" || game.turn === myColor ||
        optimistic || busy.current || accepted.current?.view !== game) return;
    const queued: Premove = { from, to, promotion, ply: game.moves.length, moves: [...game.moves] };
    premoveRef.current = queued;
    setPremove(queued);
    setError(null);
  }, [game, myColor, optimistic]);

  // Consume the queue synchronously before submitting, so Strict Mode, polling
  // and reconnection cannot submit the same premove twice.
  useEffect(() => {
    const queued = premoveRef.current;
    if (!queued || !game || !myColor) return;
    const decision = resolvePremove(queued, game, myColor);
    if (decision === "wait") return;
    clearPremove(decision === "discard" && game.status === "active" ? "Premove cancelled because it is no longer legal." : undefined);
    if (decision === "play") void sendMove(queued.from, queued.to, queued.promotion);
  }, [game, myColor, premove, clearPremove, sendMove]);

  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      if (premoveRef.current) clearPremove();
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [clearPremove]);

  const act = async (type: "resign" | "draw-offer" | "draw-accept" | "draw-decline" | "rematch") => {
    setError(null);
    try {
      await requestView(`/api/games/${id}/action`, { method: "POST", json: { type } });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}/game/${id}` : "";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this invitation link:", inviteUrl);
    }
  };

  const nav = useCallback((p: number) => setViewPly(p >= records.length ? null : Math.max(0, p)), [records.length]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft") nav(shownPly - 1);
      else if (e.key === "ArrowRight") nav(shownPly + 1);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [nav, records.length, shownPly]);

  if (fatal)
    return (
      <div className="mx-auto max-w-md space-y-4 py-16 text-center">
        <h1 className="text-2xl font-extrabold">Room not found</h1>
        <ErrorBox>{fatal}</ErrorBox>
        <Link href="/play" className="btn btn-primary">Back to Play</Link>
      </div>
    );
  if (!game)
    return (
      <div className="flex items-center justify-center gap-3 py-24 text-muted">
        <Spinner /> Connecting to room {id}…
      </div>
    );

  const mat = materialFromFen(shownFen);
  const topColor: Color = orientation === "w" ? "b" : "w";
  const botColor: Color = orientation;
  const person = (c: Color) => (c === "w" ? game.white : game.black);
  const isOnline = (c: Color) => (c === "w" ? game.whiteOnline : game.blackOnline);

  const bar = (c: Color) => {
    const p = person(c);
    return (
      <PlayerBar
        name={p?.username ?? "Waiting for opponent…"}
        subtitle={p ? String(p.rating) : undefined}
        color={c}
        clockMs={clockFor(c)}
        active={game.status === "active" && turn === c}
        online={p ? isOnline(c) : null}
        captured={c === "w" ? mat.capturedByWhite : mat.capturedByBlack}
        advantage={c === "w" ? Math.max(0, mat.diff) : Math.max(0, -mat.diff)}
      />
    );
  };

  const canMove = game.status === "active" && !!myColor && turn === myColor && !viewing && !optimistic;
  const canPremove = game.status === "active" && !!myColor && game.turn !== myColor && !viewing && !optimistic;
  const opp: Color | null = myColor ? (myColor === "w" ? "b" : "w") : null;
  const oppOffline = game.status === "active" && opp && !isOnline(opp);
  const pgn = buildPgn({
    white: game.white?.username ?? "White",
    black: game.black?.username ?? "Black",
    result: game.result ?? "*",
    sans: game.moves,
    termination: game.termination,
    timeControl: `${game.baseMs / 1000}+${game.incrementMs / 1000}`,
    event: "Online Game",
  });
  const detect = (() => {
    try {
      return detectGameEnd(replay(game.moves).chess);
    } catch {
      return null;
    }
  })();
  void detect;
  const myDelta = myColor === "w" ? game.whiteRatingDelta : myColor === "b" ? game.blackRatingDelta : null;
  const iWon = game.result && myColor && ((game.result === "1-0" && myColor === "w") || (game.result === "0-1" && myColor === "b"));

  return (
    <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <div className="game-board-layout mx-auto w-full min-w-0 max-w-[min(100%,calc(100dvh-16.5rem))]">
          {offline && (
            <div className="game-board-notice mb-2 flex items-center gap-2 rounded-lg bg-yellow-500/15 px-3 py-2 text-sm font-semibold text-yellow-500">
              <WifiOff size={16} /> Connection lost — reconnecting automatically…
            </div>
          )}
          <div className="game-player-top">{bar(topColor)}</div>
          <div className="game-board-center my-1.5">
            <Board
              fen={shownFen}
              orientation={orientation}
              movable={canMove ? myColor : null}
              premoveColor={canPremove ? myColor : null}
              queuedPremove={!viewing ? premove : null}
              onPremove={queuePremove}
              lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
              onMove={(f, t, p) => void sendMove(f, t, p)}
              onIllegalMove={() => playSound("illegal")}
              animate={!viewing}
            />
          </div>
          <div className="game-player-bottom">{bar(botColor)}</div>
          {premove && (
            <div className="game-premove-notice mt-1 flex items-center justify-between gap-2 rounded-lg bg-blue-500/15 px-3 py-1 text-sm" role="status">
              <span>Premove {premove.from}–{premove.to}{premove.promotion ? `=${premove.promotion.toUpperCase()}` : ""} queued</span>
              <button type="button" className="btn btn-secondary !min-h-9 !px-3" onClick={() => clearPremove()}>Cancel premove</button>
            </div>
          )}
        </div>
      </div>

      <aside className="card flex flex-col gap-3 p-3 lg:max-h-[calc(100dvh-7rem)]">
        <div className="flex items-center justify-between px-1 text-sm font-bold">
          <span>Room <span className="font-mono tracking-widest">{id}</span></span>
          <span className="text-xs font-semibold text-muted">{tcLabel({ base: game.baseMs / 1000, inc: game.incrementMs / 1000 })}</span>
        </div>

        {game.status === "waiting" && (
          <div className="space-y-3 rounded-xl bg-panel2 p-4">
            {myColor ? (
              <>
                <div className="flex items-center gap-2 font-bold"><Spinner /> Waiting for your opponent…</div>
                <p className="text-sm text-muted">Share this link or room code. The game starts as soon as they join. You play {myColor === "w" ? "White" : "Black"}.</p>
                <div className="rounded-lg border border-line bg-bg px-3 py-2 text-center font-mono text-2xl font-bold tracking-[0.3em]">{id}</div>
                <input readOnly className="input text-sm" value={inviteUrl} onFocus={(e) => e.currentTarget.select()} />
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn btn-primary" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy link"}</button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => (navigator.share ? navigator.share({ title: "Play chess with me", url: inviteUrl }).catch(() => {}) : copy())}
                  >
                    <Share2 size={16} /> Share
                  </button>
                </div>
              </>
            ) : !user ? (
              <>
                <p className="text-sm">You&apos;ve been invited to a game ({game.white?.username ?? game.black?.username} is waiting). Log in to join.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Link className="btn btn-primary" href={`/login?next=/game/${id}`}>Log in</Link>
                  <Link className="btn btn-secondary" href={`/register?next=/game/${id}`}>Sign up</Link>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 font-bold"><Spinner /> Joining game…</div>
            )}
          </div>
        )}

        {error && <ErrorBox>{error}</ErrorBox>}
        {oppOffline && (
          <div className="rounded-lg bg-yellow-500/15 px-3 py-2 text-sm text-yellow-500">
            Your opponent appears to be disconnected. If they don&apos;t return within about 90 seconds the game is awarded to you.
          </div>
        )}
        {game.status === "active" && myColor && game.drawOfferBy && game.drawOfferBy !== myColor && (
          <div className="space-y-2 rounded-lg bg-accent/15 p-3">
            <div className="text-sm font-bold">Your opponent offers a draw</div>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-primary" onClick={() => act("draw-accept")}><Check size={16} /> Accept</button>
              <button className="btn btn-secondary" onClick={() => act("draw-decline")}><X size={16} /> Decline</button>
            </div>
          </div>
        )}
        {game.status === "active" && myColor && game.drawOfferBy === myColor && <div className="rounded-lg bg-panel2 px-3 py-2 text-sm">Draw offer sent — waiting for a reply…</div>}
        {game.status === "active" && myColor && (
          <div className={`rounded-lg px-3 py-2 text-sm font-semibold ${turn === myColor ? "bg-accent/20" : "bg-panel2 text-muted"}`}>
            {turn === myColor ? "Your move" : "Opponent is thinking… You can queue a premove."}
          </div>
        )}
        {game.status === "finished" && (
          <div className="rounded-lg bg-accent/15 px-3 py-2 text-sm font-semibold">
            {terminationMessage(game.result, game.termination)} <span className="text-muted">({game.result})</span>
          </div>
        )}

        <MoveList records={records} current={shownPly} onSelect={nav} />

        <div className="flex items-center justify-center gap-1.5">
          <button className="btn btn-secondary !px-3" onClick={() => nav(0)} aria-label="First"><ChevronsLeft size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(shownPly - 1)} aria-label="Previous"><ChevronLeft size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(shownPly + 1)} aria-label="Next"><ChevronRight size={18} /></button>
          <button className="btn btn-secondary !px-3" onClick={() => nav(records.length)} aria-label="Latest"><ChevronsRight size={18} /></button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-secondary" onClick={() => setFlipped((f) => !f)}><RefreshCw size={16} /> Flip</button>
          <button className="btn btn-secondary" onClick={() => downloadText(`${id}.pgn`, pgn)} disabled={game.moves.length === 0}><Download size={16} /> PGN</button>
          {game.status === "active" && myColor && (
            <>
              <button className="btn btn-secondary" onClick={() => setModal("resign")}><Flag size={16} /> Resign</button>
              <button className="btn btn-secondary" onClick={() => act("draw-offer")} disabled={game.moves.length < 2 || game.drawOfferBy === myColor}><Handshake size={16} /> Offer draw</button>
            </>
          )}
          {game.status === "finished" && myColor && (
            <>
              <button className="btn btn-primary" onClick={() => act("rematch")} disabled={game.rematchOfferBy === myColor}>
                <RotateCcw size={16} /> {game.rematchOfferBy === opp ? "Accept rematch" : game.rematchOfferBy === myColor ? "Rematch sent…" : "Rematch"}
              </button>
              <button className="btn btn-secondary" onClick={() => savedId && router.push(`/review/${savedId}`)} disabled={!savedId || game.moves.length === 0}>Review</button>
            </>
          )}
        </div>
        {game.status === "finished" && game.rematchOfferBy && game.rematchOfferBy === opp && <p className="text-center text-xs font-semibold text-accent">Your opponent wants a rematch!</p>}
      </aside>

      {modal === "resign" && (
        <Modal title="Resign this game?" onClose={() => setModal(null)}>
          <p className="mb-4 text-sm text-muted">Your opponent will be declared the winner.</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn btn-danger" onClick={() => { setModal(null); void act("resign"); }}>Resign</button>
          </div>
        </Modal>
      )}
      {modal === "result" && game.status === "finished" && (
        <Modal title={iWon ? "You won! 🎉" : game.result === "1/2-1/2" ? "Draw" : "You lost"} onClose={() => setModal(null)}>
          <div className="mb-1 text-3xl font-extrabold">{game.result}</div>
          <p className="mb-1 text-muted">{terminationMessage(game.result, game.termination)}</p>
          {myDelta !== null && (
            <p className="mb-3 text-sm font-bold">
              Rating: <span className={myDelta >= 0 ? "text-accent" : "text-red-400"}>{myDelta >= 0 ? "+" : ""}{myDelta}</span>
            </p>
          )}
          <div className="mt-3 grid gap-2">
            <button className="btn btn-primary" onClick={() => { setModal(null); void act("rematch"); }} disabled={game.rematchOfferBy === myColor}>
              <RotateCcw size={16} /> {game.rematchOfferBy === opp ? "Accept rematch" : "Offer rematch"}
            </button>
            <button className="btn btn-secondary" onClick={() => savedId && router.push(`/review/${savedId}`)} disabled={!savedId || game.moves.length === 0}>
              {savedId || game.moves.length === 0 ? "Review Game" : <><Spinner /> Preparing review…</>}
            </button>
            <Link href="/play" className="btn btn-secondary">New game</Link>
          </div>
        </Modal>
      )}
      <span className="hidden">{fen}</span>
    </div>
  );
}
