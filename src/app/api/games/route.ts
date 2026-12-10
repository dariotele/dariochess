import { z } from "zod";
import { requireUser } from "@/server/auth";
import { createGame, listMyOpenGames } from "@/server/games";
import { handle, ok, readJson } from "@/server/http";

export const dynamic = "force-dynamic";

const schema = z.object({
  base: z.number().int().min(15, "Minimum time is 15 seconds.").max(10800, "Maximum time is 3 hours."),
  inc: z.number().int().min(0).max(180, "Maximum increment is 180 seconds."),
  color: z.enum(["w", "b", "random"]),
});

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const body = schema.parse(await readJson(req));
    const id = await createGame(user, body);
    return ok({ id }, 201);
  });
}

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    return ok({ games: await listMyOpenGames(user) });
  });
}
