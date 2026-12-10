import { getCurrentUser } from "@/server/auth";
import { getGameView } from "@/server/games";
import { handle, ok } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await getCurrentUser();
    return ok(await getGameView(id.toUpperCase().slice(0, 12), user));
  });
}
