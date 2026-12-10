import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { savedGames } from "@/db/schema";
import { parsePgn } from "@/lib/chess-utils";
import { requireUser } from "@/server/auth";
import { HttpError, handle, ok, readJson } from "@/server/http";

export const dynamic = "force-dynamic";

const schema = z.object({
  pgn: z.string().min(1).max(100_000),
  white: z.string().max(60),
  black: z.string().max(60),
  result: z.enum(["1-0", "0-1", "1/2-1/2", "*"]),
  termination: z.string().max(40).nullable(),
  mode: z.enum(["local", "computer", "import"]),
  userColor: z.enum(["w", "b"]).nullable(),
  timeControl: z.string().max(20).nullable(),
});

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const online = new URL(req.url).searchParams.get("online");
    if (online) {
      const [row] = await db
        .select({ id: savedGames.id })
        .from(savedGames)
        .where(and(eq(savedGames.userId, user.id), eq(savedGames.onlineGameId, online.toUpperCase().slice(0, 12))));
      return ok({ id: row?.id ?? null });
    }
    const rows = await db.select().from(savedGames).where(eq(savedGames.userId, user.id)).orderBy(desc(savedGames.createdAt)).limit(200);
    // omit the heavy analysis blob from the list; send a flag instead
    return ok({ games: rows.map((r) => ({ ...r, analysis: r.analysis ? { cached: true } : null })) });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const body = schema.parse(await readJson(req));
    try {
      parsePgn(body.pgn); // reject PGNs with illegal moves — never trust the client
    } catch {
      throw new HttpError(400, "The PGN contains illegal or unreadable moves.");
    }
    const [row] = await db.insert(savedGames).values({ ...body, userId: user.id }).returning({ id: savedGames.id });
    return ok({ id: row.id }, 201);
  });
}
