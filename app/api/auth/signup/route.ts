import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword, issueToken } from "@/lib/auth";
import { parseProfile } from "@/lib/profile";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "a valid email is required" }, { status: 400 });
  if (password.length < 8) return Response.json({ error: "password must be at least 8 characters" }, { status: 400 });
  const parsed = parseProfile(body);
  if ("error" in parsed) return Response.json(parsed, { status: 400 });

  const [user] = await db.insert(users)
    .values({ email, passwordHash: hashPassword(password), ...parsed.profile })
    .onConflictDoNothing().returning({ id: users.id });
  if (!user) return Response.json({ error: "email already registered" }, { status: 409 });
  return Response.json({ token: await issueToken(user.id) }, { status: 201 });
}
