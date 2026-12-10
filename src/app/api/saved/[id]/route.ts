import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { savedGames } from "@/db/schema";
import { requireUser } from "@/server/auth";
import { HttpError, handle, ok, readJson } from "@/server/http";

export const dynamic = "force-dynamic";

const uuid = z.string().uuid();

async function own(id: string, userId: string) {
  if (!uuid.safeParse(id).success) throw new HttpError(404, "Game not found.");
  const [row] = await db.select().from(savedGames).where(and(eq(savedGames.id, id), eq(savedGames.userId, userId)));
  if (!row) throw new HttpError(404, "Game not found.");
  return row;
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    return ok({ game: await own(id, user.id) });
  });
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    await own(id, user.id);
    const body = z.object({ analysis: z.object({ version: z.literal(1), depth: z.number() }).passthrough() }).parse(await readJson(req));
    await db.update(savedGames).set({ analysis: body.analysis }).where(eq(savedGames.id, id));
    return ok({ ok: true });
  });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    await own(id, user.id);
    await db.delete(savedGames).where(eq(savedGames.id, id));
    return ok({ ok: true });
  });
}
