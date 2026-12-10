import { eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, hashPassword } from "@/server/auth";
import { HttpError, handle, ok, readJson } from "@/server/http";

const schema = z.object({
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_]{3,20}$/, "Username must be 3-20 characters: letters, numbers or underscore."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  password: z.string().min(8, "Password must be at least 8 characters.").max(100),
});

export async function POST(req: Request) {
  return handle(async () => {
    const { username, email, password } = schema.parse(await readJson(req));
    const dup = await db
      .select({ id: users.id })
      .from(users)
      .where(or(sql`lower(${users.username}) = ${username.toLowerCase()}`, eq(users.email, email)))
      .limit(1);
    if (dup.length) throw new HttpError(409, "That username or email is already registered.");
    const [u] = await db
      .insert(users)
      .values({ username, email, passwordHash: await hashPassword(password) })
      .returning({ id: users.id, username: users.username, rating: users.rating });
    await createSession(u.id);
    return ok({ user: u }, 201);
  });
}
