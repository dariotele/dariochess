import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { savedGames, users } from "@/db/schema";
import { HttpError, handle, ok } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ username: string }> }) {
  return handle(async () => {
    const { username } = await ctx.params;
    const [u] = await db
      .select({ id: users.id, username: users.username, rating: users.rating, createdAt: users.createdAt })
      .from(users)
      .where(sql`lower(${users.username}) = ${decodeURIComponent(username).toLowerCase()}`);
    if (!u) throw new HttpError(404, "Player not found.");
    const rows = await db
      .select({ result: savedGames.result, userColor: savedGames.userColor, mode: savedGames.mode })
      .from(savedGames)
      .where(eq(savedGames.userId, u.id));
    const stats = { games: 0, wins: 0, losses: 0, draws: 0, online: 0 };
    for (const r of rows) {
      if (r.mode === "import") continue;
      stats.games++;
      if (r.mode === "online") stats.online++;
      if (r.result === "1/2-1/2") stats.draws++;
      else if (r.userColor && ((r.result === "1-0" && r.userColor === "w") || (r.result === "0-1" && r.userColor === "b"))) stats.wins++;
      else if (r.userColor && (r.result === "1-0" || r.result === "0-1")) stats.losses++;
    }
    const recent = await db
      .select({ id: savedGames.id, white: savedGames.white, black: savedGames.black, result: savedGames.result, mode: savedGames.mode, createdAt: savedGames.createdAt, userColor: savedGames.userColor })
      .from(savedGames)
      .where(eq(savedGames.userId, u.id))
      .orderBy(desc(savedGames.createdAt))
      .limit(0);
    return ok({ user: { username: u.username, rating: u.rating, createdAt: u.createdAt }, stats, recent });
  });
}
