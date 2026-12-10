import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, verifyPassword } from "@/server/auth";
import { HttpError, handle, ok, readJson } from "@/server/http";

const schema = z.object({ identifier: z.string().trim().min(1, "Enter your username or email.").max(200), password: z.string().min(1, "Enter your password.").max(100) });

export async function POST(req: Request) {
  return handle(async () => {
    const { identifier, password } = schema.parse(await readJson(req));
    const [u] = await db
      .select()
      .from(users)
      .where(identifier.includes("@") ? eq(users.email, identifier.toLowerCase()) : sql`lower(${users.username}) = ${identifier.toLowerCase()}`)
      .limit(1);
    if (!u || !(await verifyPassword(password, u.passwordHash))) throw new HttpError(401, "Incorrect username/email or password.");
    await createSession(u.id);
    return ok({ user: { id: u.id, username: u.username, rating: u.rating } });
  });
}
