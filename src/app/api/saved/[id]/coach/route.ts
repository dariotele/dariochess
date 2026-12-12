import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { games, savedGames } from "@/db/schema";
import { requireUser } from "@/server/auth";
import { HttpError, handle, ok } from "@/server/http";
import { CoachError, requestSchema, runCoach, takeRateLimit } from "@/server/coach/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    // Browsers send an Origin on same-origin POSTs. Reject cross-origin requests explicitly.
    const origin = req.headers.get("origin");
    const host = req.headers.get("host");
    if (!origin || !host) throw new HttpError(403, "Invalid request origin.");
    let originHost: string;
    try { originHost = new URL(origin).host; } catch { throw new HttpError(403, "Invalid request origin."); }
    if (originHost !== host) throw new HttpError(403, "Invalid request origin.");
    const user = await requireUser();
    const { id } = await ctx.params;
    if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, "Game not found.");
    const [game] = await db.select({ pgn: savedGames.pgn }).from(savedGames).where(and(eq(savedGames.id, id), eq(savedGames.userId, user.id))).limit(1);
    if (!game) throw new HttpError(404, "Game not found.");
    const [active] = await db.select({ id: games.id }).from(games).where(and(eq(games.status, "active"), or(eq(games.whiteId, user.id), eq(games.blackId, user.id)))).limit(1);
    if (active) throw new HttpError(409, "Coach is unavailable while you have an active online game.");
    if (!takeRateLimit(user.id)) throw new HttpError(429, "Too many coach requests. Please wait a minute.");
    if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new HttpError(415, "Expected JSON.");
    // Limit even chunked requests without reading an unbounded body.
    const reader = req.body?.getReader();
    if (!reader) throw new HttpError(400, "Request body is required.");
    const chunks: Uint8Array[] = []; let length = 0;
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      length += value.byteLength;
      if (length > 4096) { await reader.cancel(); throw new HttpError(413, "Request is too large."); }
      chunks.push(value);
    }
    let body: unknown;
    try { body = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks))); } catch { throw new HttpError(400, "Request body must be valid JSON."); }
    const input = requestSchema.parse(body);
    try { return ok(await runCoach(user.id, game.pgn, input)); }
    catch (err) {
      if (err instanceof CoachError) throw new HttpError(err.status, err.message);
      // Never send engine, provider, prompt, game, or credential details to the client.
      throw new HttpError(503, "Independent engine analysis failed or timed out. Please try again later.");
    }
  });
}
