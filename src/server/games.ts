import { randomInt } from "node:crypto";
import { Chess } from "chess.js";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { games, savedGames, users } from "@/db/schema";
import { buildPgn, detectGameEnd, replay, START_FEN, type Color } from "@/lib/chess-utils";
import type { AuthUser } from "./auth";
import { HttpError } from "./http";

type Game = typeof games.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const ONLINE_MS = 15_000; // heartbeat window to show "online"
const ABANDON_MS = 90_000; // no heartbeat for this long => abandoned
const ID_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function makeId() {
  let s = "";
  for (let i = 0; i < 6; i++) s += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
  return s;
}

export async function createGame(user: AuthUser, opts: { base: number; inc: number; color: "w" | "b" | "random" }) {
  const color: Color = opts.color === "random" ? (randomInt(2) === 0 ? "w" : "b") : opts.color;
  const baseMs = opts.base * 1000;
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = makeId();
    try {
      await db.insert(games).values({
        id,
        whiteId: color === "w" ? user.id : null,
        blackId: color === "b" ? user.id : null,
        status: "waiting",
        fen: START_FEN,
        moves: [],
        baseMs,
        incrementMs: opts.inc * 1000,
        whiteTimeMs: baseMs,
        blackTimeMs: baseMs,
        whiteSeenAt: color === "w" ? new Date() : null,
        blackSeenAt: color === "b" ? new Date() : null,
      });
      return id;
    } catch (e) {
      if (attempt === 4) throw e;
    }
  }
  throw new HttpError(500, "Could not create a room.");
}

async function lockGame(tx: Tx, id: string): Promise<Game> {
  const [g] = await tx.select().from(games).where(eq(games.id, id)).for("update");
  if (!g) throw new HttpError(404, "Game not found. Check the room code.");
  return g;
}

function colorOf(g: Game, userId: string | undefined): Color | null {
  if (!userId) return null;
  if (g.whiteId === userId) return "w";
  if (g.blackId === userId) return "b";
  return null;
}

/** Can `color` still deliver mate with its remaining pieces? (used for timeout-vs-insufficient-material) */
function hasMatingMaterial(fen: string, color: Color): boolean {
  const board = fen.split(" ")[0];
  let minors = 0;
  for (const ch of board) {
    if (!/[a-zA-Z]/.test(ch)) continue;
    const isWhite = ch === ch.toUpperCase();
    if ((color === "w") !== isWhite) continue;
    const t = ch.toLowerCase();
    if (t === "p" || t === "r" || t === "q") return true;
    if (t === "n" || t === "b") minors++;
  }
  return minors >= 2;
}

function liveClocks(g: Game, now: number) {
  let w = g.whiteTimeMs;
  let b = g.blackTimeMs;
  if (g.status === "active" && g.moves.length >= 2 && g.lastMoveAt) {
    const el = now - g.lastMoveAt.getTime();
    if (g.moves.length % 2 === 0) w -= el;
    else b -= el;
  }
  return { w, b };
}

async function finish(tx: Tx, g: Game, result: "1-0" | "0-1" | "1/2-1/2", termination: string, patch: Partial<Game> = {}) {
  if (g.finalized) return;
  const now = new Date();
  const clocks = liveClocks(g, now.getTime());
  const rated = !!g.whiteId && !!g.blackId && g.moves.length >= 2;
  let wDelta: number | null = null;
  let bDelta: number | null = null;

  const ids = [g.whiteId, g.blackId].filter((x): x is string => !!x);
  const people = ids.length ? await tx.select().from(users).where(inArray(users.id, ids)) : [];
  const white = people.find((p) => p.id === g.whiteId);
  const black = people.find((p) => p.id === g.blackId);

  if (rated && white && black) {
    const score = result === "1-0" ? 1 : result === "0-1" ? 0 : 0.5;
    const expected = 1 / (1 + Math.pow(10, (black.rating - white.rating) / 400));
    wDelta = Math.round(32 * (score - expected));
    bDelta = -wDelta;
    await tx.update(users).set({ rating: Math.max(100, white.rating + wDelta) }).where(eq(users.id, white.id));
    await tx.update(users).set({ rating: Math.max(100, black.rating + bDelta) }).where(eq(users.id, black.id));
  }

  await tx
    .update(games)
    .set({
      whiteTimeMs: Math.max(0, clocks.w),
      blackTimeMs: Math.max(0, clocks.b),
      ...patch,
      status: "finished",
      result,
      termination,
      finishedAt: now,
      drawOfferBy: null,
      finalized: true,
      whiteRatingDelta: wDelta,
      blackRatingDelta: bDelta,
    })
    .where(eq(games.id, g.id));

  // Save to each player's history
  const moves = patch.moves ?? g.moves;
  if (moves.length > 0) {
    const pgn = buildPgn({
      white: white?.username ?? "White",
      black: black?.username ?? "Black",
      result,
      sans: moves,
      termination,
      timeControl: `${g.baseMs / 1000}+${g.incrementMs / 1000}`,
      event: "Online Game",
    });
    for (const [p, c] of [
      [white, "w"],
      [black, "b"],
    ] as const) {
      if (!p) continue;
      await tx.insert(savedGames).values({
        userId: p.id,
        pgn,
        white: white?.username ?? "White",
        black: black?.username ?? "Black",
        result,
        termination,
        mode: "online",
        userColor: c,
        onlineGameId: g.id,
        timeControl: `${g.baseMs / 1000 / 60}+${g.incrementMs / 1000}`,
      });
    }
  }
}

/** Lazily applies time-outs and abandonment. Must run inside a locked transaction. */
async function settle(tx: Tx, g: Game, viewerId?: string, now = Date.now()): Promise<Game> {
  if (g.status !== "active") return g;
  const clocks = liveClocks(g, now);
  const turn: Color = g.moves.length % 2 === 0 ? "w" : "b";

  if (g.moves.length >= 2 && (turn === "w" ? clocks.w : clocks.b) <= 0) {
    const winner: Color = turn === "w" ? "b" : "w";
    const draw = !hasMatingMaterial(g.fen, winner);
    const patch: Partial<Game> = turn === "w" ? { whiteTimeMs: 0 } : { blackTimeMs: 0 };
    await finish(tx, g, draw ? "1/2-1/2" : winner === "w" ? "1-0" : "0-1", draw ? "timeout-insufficient" : "timeout", patch);
    return (await tx.select().from(games).where(eq(games.id, g.id)))[0];
  }

  const me = colorOf(g, viewerId);
  if (me) {
    const other: Color = me === "w" ? "b" : "w";
    const seen = other === "w" ? g.whiteSeenAt : g.blackSeenAt;
    if (seen && now - seen.getTime() > ABANDON_MS) {
      await finish(tx, g, me === "w" ? "1-0" : "0-1", "abandoned");
      return (await tx.select().from(games).where(eq(games.id, g.id)))[0];
    }
  }
  return g;
}

async function viewOf(g: Game, viewerId?: string) {
  const ids = [g.whiteId, g.blackId].filter((x): x is string => !!x);
  const people = ids.length ? await db.select().from(users).where(inArray(users.id, ids)) : [];
  const pub = (id: string | null) => {
    const p = people.find((x) => x.id === id);
    return p ? { id: p.id, username: p.username, rating: p.rating } : null;
  };
  const now = Date.now();
  const online = (d: Date | null) => !!d && now - d.getTime() < ONLINE_MS;
  return {
    id: g.id,
    status: g.status as "waiting" | "active" | "finished",
    fen: g.fen,
    moves: g.moves,
    turn: (g.moves.length % 2 === 0 ? "w" : "b") as Color,
    result: g.result,
    termination: g.termination,
    white: pub(g.whiteId),
    black: pub(g.blackId),
    baseMs: g.baseMs,
    incrementMs: g.incrementMs,
    whiteTimeMs: g.whiteTimeMs,
    blackTimeMs: g.blackTimeMs,
    lastMoveAt: g.lastMoveAt?.getTime() ?? null,
    serverNow: now,
    color: colorOf(g, viewerId),
    drawOfferBy: g.drawOfferBy as Color | null,
    rematchOfferBy: g.rematchOfferBy as Color | null,
    rematchGameId: g.rematchGameId,
    whiteOnline: online(g.whiteSeenAt),
    blackOnline: online(g.blackSeenAt),
    whiteRatingDelta: g.whiteRatingDelta,
    blackRatingDelta: g.blackRatingDelta,
  };
}

export type GameView = Awaited<ReturnType<typeof viewOf>>;

/** Reads game state, records a heartbeat for the viewer and resolves time-outs / abandonment. */
export async function getGameView(id: string, viewer?: AuthUser | null): Promise<GameView> {
  const [g0] = await db.select().from(games).where(eq(games.id, id));
  if (!g0) throw new HttpError(404, "Game not found. Check the room code.");
  const me = colorOf(g0, viewer?.id);
  let g = g0;

  if (me && g.status !== "finished") {
    const seen = me === "w" ? g.whiteSeenAt : g.blackSeenAt;
    if (!seen || Date.now() - seen.getTime() > 4000) {
      await db
        .update(games)
        .set(me === "w" ? { whiteSeenAt: new Date() } : { blackSeenAt: new Date() })
        .where(eq(games.id, id));
      g = { ...g, ...(me === "w" ? { whiteSeenAt: new Date() } : { blackSeenAt: new Date() }) };
    }
  }

  if (g.status === "active") {
    const clocks = liveClocks(g, Date.now());
    const turn: Color = g.moves.length % 2 === 0 ? "w" : "b";
    const flagged = g.moves.length >= 2 && (turn === "w" ? clocks.w : clocks.b) <= 0;
    const other = me ? (me === "w" ? g.blackSeenAt : g.whiteSeenAt) : null;
    const stale = !!other && Date.now() - other.getTime() > ABANDON_MS;
    if (flagged || stale) {
      g = await db.transaction(async (tx) => settle(tx, await lockGame(tx, id), viewer?.id));
    }
  }
  return viewOf(g, viewer?.id);
}

export async function joinGame(user: AuthUser, id: string): Promise<GameView> {
  const g = await db.transaction(async (tx) => {
    const g = await lockGame(tx, id);
    if (colorOf(g, user.id)) return g; // already seated (re-join after refresh)
    if (g.status !== "waiting") throw new HttpError(403, "This game already has two players.");
    const seat = g.whiteId ? { blackId: user.id, blackSeenAt: new Date() } : { whiteId: user.id, whiteSeenAt: new Date() };
    await tx.update(games).set({ ...seat, status: "active", lastMoveAt: new Date() }).where(eq(games.id, id));
    return (await tx.select().from(games).where(eq(games.id, id)))[0];
  });
  return viewOf(g, user.id);
}

export async function playMove(
  user: AuthUser,
  id: string,
  mv: { from: string; to: string; promotion?: string; ply: number },
): Promise<GameView> {
  let settledInactive = false;
  const g = await db.transaction(async (tx) => {
    let g = await lockGame(tx, id);
    const me = colorOf(g, user.id);
    if (!me) throw new HttpError(403, "You are not a player in this game.");
    // Use one instant after acquiring the row lock for both flag adjudication and
    // clock switching, so the submitting player is not charged for rule processing.
    const committedAt = Date.now();
    g = await settle(tx, g, user.id, committedAt);
    if (g.status !== "active") {
      settledInactive = true;
      return g;
    }
    const turn: Color = g.moves.length % 2 === 0 ? "w" : "b";
    if (turn !== me) throw new HttpError(409, "It is not your turn.");
    if (mv.ply !== g.moves.length) throw new HttpError(409, "Your board is out of date. Syncing…");

    // Authoritative rules check
    const { chess } = replay(g.moves);
    let played;
    try {
      played = chess.move({ from: mv.from, to: mv.to, promotion: mv.promotion });
    } catch {
      throw new HttpError(400, "Illegal move.");
    }

    // Authoritative clocks (clocks start running after each side's first move)
    const now = new Date(committedAt);
    let wTime = g.whiteTimeMs;
    let bTime = g.blackTimeMs;
    if (g.moves.length >= 2 && g.lastMoveAt) {
      const elapsed = now.getTime() - g.lastMoveAt.getTime();
      if (me === "w") wTime = wTime - elapsed + g.incrementMs;
      else bTime = bTime - elapsed + g.incrementMs;
    }

    const moves = [...g.moves, played.san];
    const patch = {
      moves,
      fen: chess.fen(),
      whiteTimeMs: Math.max(0, wTime),
      blackTimeMs: Math.max(0, bTime),
      lastMoveAt: now,
      drawOfferBy: null,
    };
    await tx.update(games).set(patch).where(eq(games.id, id));
    const updated = { ...g, ...patch };
    const end = detectGameEnd(chess);
    if (end.over && end.result !== "*") {
      await finish(tx, updated, end.result, end.termination ?? "draw", patch);
    }
    return (await tx.select().from(games).where(eq(games.id, id)))[0];
  });
  if (settledInactive) throw new HttpError(409, "This game is not active.");
  return viewOf(g, user.id);
}

export type GameAction = "resign" | "draw-offer" | "draw-accept" | "draw-decline" | "rematch";

export async function gameAction(user: AuthUser, id: string, action: GameAction): Promise<GameView> {
  let settledInactive = false;
  const g = await db.transaction(async (tx) => {
    let g = await lockGame(tx, id);
    const me = colorOf(g, user.id);
    if (!me) throw new HttpError(403, "You are not a player in this game.");
    const wasActive = g.status === "active";
    g = await settle(tx, g, user.id);
    // Do not roll back a result settled by this request when rejecting an action.
    if (wasActive && g.status !== "active" && action !== "rematch") {
      settledInactive = true;
      return g;
    }
    const opp: Color = me === "w" ? "b" : "w";

    if (action === "rematch") {
      if (g.status !== "finished") throw new HttpError(409, "The game is still in progress.");
      if (g.rematchGameId) return g;
      if (g.rematchOfferBy === opp) {
        const newId = makeId();
        const now = new Date();
        await tx.insert(games).values({
          id: newId,
          whiteId: g.blackId,
          blackId: g.whiteId,
          status: "active",
          fen: START_FEN,
          moves: [],
          baseMs: g.baseMs,
          incrementMs: g.incrementMs,
          whiteTimeMs: g.baseMs,
          blackTimeMs: g.baseMs,
          lastMoveAt: now,
          whiteSeenAt: now,
          blackSeenAt: now,
        });
        await tx.update(games).set({ rematchGameId: newId }).where(eq(games.id, id));
      } else {
        await tx.update(games).set({ rematchOfferBy: me }).where(eq(games.id, id));
      }
      return (await tx.select().from(games).where(eq(games.id, id)))[0];
    }

    if (g.status !== "active") throw new HttpError(409, "This game is not active.");

    switch (action) {
      case "resign":
        await finish(tx, g, me === "w" ? "0-1" : "1-0", "resignation");
        break;
      case "draw-offer":
        if (g.moves.length < 2) throw new HttpError(409, "Make a move before offering a draw.");
        if (g.drawOfferBy === opp) await finish(tx, g, "1/2-1/2", "agreement");
        else await tx.update(games).set({ drawOfferBy: me }).where(eq(games.id, id));
        break;
      case "draw-accept":
        if (g.drawOfferBy !== opp) throw new HttpError(409, "There is no draw offer to accept.");
        await finish(tx, g, "1/2-1/2", "agreement");
        break;
      case "draw-decline":
        if (g.drawOfferBy === opp) await tx.update(games).set({ drawOfferBy: null }).where(eq(games.id, id));
        break;
    }
    return (await tx.select().from(games).where(eq(games.id, id)))[0];
  });
  if (settledInactive) throw new HttpError(409, "This game is not active.");
  return viewOf(g, user.id);
}

export async function listMyOpenGames(user: AuthUser) {
  const rows = await db
    .select()
    .from(games)
    .where(and(or(eq(games.whiteId, user.id), eq(games.blackId, user.id)), inArray(games.status, ["waiting", "active"])))
    .orderBy(desc(games.createdAt))
    .limit(10);
  return rows.map((g) => ({
    id: g.id,
    status: g.status,
    baseMs: g.baseMs,
    incrementMs: g.incrementMs,
    color: colorOf(g, user.id),
    moves: g.moves.length,
  }));
}
