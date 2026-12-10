import { requireUser } from "@/server/auth";
import { joinGame } from "@/server/games";
import { handle, ok } from "@/server/http";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await requireUser();
    return ok(await joinGame(user, id.toUpperCase().slice(0, 12)));
  });
}
