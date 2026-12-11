import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userSettings } from "@/db/schema";
import { sanitizeSettings, settingsUpdateSchema } from "@/lib/settings-model";
import { requireUser } from "@/server/auth";
import { handle, ok, readJson } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1);
    return ok({ settings: row?.settings ?? null, updatedAt: row?.updatedAt.toISOString() ?? null });
  });
}

export async function PUT(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    const body = settingsUpdateSchema.parse(await readJson(request));
    // Re-normalize on the server boundary so persisted documents are always in the canonical form.
    const settings = sanitizeSettings(body.settings);
    await db
      .insert(userSettings)
      .values({ userId: user.id, settings, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { settings, updatedAt: new Date() },
      });
    return ok({ saved: true });
  });
}
