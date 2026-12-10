import { z } from "zod";
import { requireUser } from "@/server/auth";
import { gameAction } from "@/server/games";
import { handle, ok, readJson } from "@/server/http";

const schema = z.object({ type: z.enum(["resign", "draw-offer", "draw-accept", "draw-decline", "rematch"]) });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await requireUser();
    const { type } = schema.parse(await readJson(req));
    return ok(await gameAction(user, id.toUpperCase().slice(0, 12), type));
  });
}
