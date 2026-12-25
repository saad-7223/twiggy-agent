import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { userFromRequest } from "@/lib/auth";
import { parseProfile } from "@/lib/profile";

const unauthorized = () => Response.json({ error: "missing or invalid token" }, { status: 401 });

export async function GET(req: Request) {
  const user = await userFromRequest(req);
  return user ? Response.json(user) : unauthorized();
}

export async function PATCH(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  // Merge with the current profile so the client can send only the fields it wants to change.
  const parsed = parseProfile({ ...user, ...(await req.json().catch(() => ({}))) });
  if ("error" in parsed) return Response.json(parsed, { status: 400 });
  await db.update(users).set(parsed.profile).where(eq(users.id, user.id));
  return Response.json({ ...user, ...parsed.profile });
}
