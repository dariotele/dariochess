import { z } from "zod";
import { requireUser } from "@/server/auth";
import { playMove } from "@/server/games";
import { handle, ok, readJson } from "@/server/http";

const schema = z.object({
  from: z.string().regex(/^[a-h][1-8]$/),
  to: z.string().regex(/^[a-h][1-8]$/),
  promotion: z.enum(["q", "r", "b", "n"]).optional(),
  ply: z.number().int().min(0).max(1000),
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await requireUser();
    const body = schema.parse(await readJson(req));
    return ok(await playMove(user, id.toUpperCase().slice(0, 12), body));
  });
}
