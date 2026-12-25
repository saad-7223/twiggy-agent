import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { verifyPassword, issueToken } from "@/lib/auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const [user] = await db.select({ id: users.id, passwordHash: users.passwordHash }).from(users).where(eq(users.email, email));
  // Same message for unknown email and wrong password, so attackers can't probe which emails exist.
  if (!user?.passwordHash || !verifyPassword(String(body?.password ?? ""), user.passwordHash))
    return Response.json({ error: "wrong email or password" }, { status: 401 });
  return Response.json({ token: await issueToken(user.id) });
}
