import { getCurrentUser } from "@/server/auth";
import { handle, ok } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => ok({ user: await getCurrentUser() }));
}
