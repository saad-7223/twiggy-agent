import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { issueToken } from "@/lib/auth";
import { parseProfile } from "@/lib/profile";

export async function POST(req: Request) {
  const parsed = parseProfile(await req.json().catch(() => null));
  if ("error" in parsed) return Response.json(parsed, { status: 400 });
  // A fresh user per call, so every eval run starts with an empty cart and no orders.
  const [user] = await db.insert(users)
    .values({ email: `eval-${randomUUID()}@eval.twiggy`, ...parsed.profile })
    .returning({ id: users.id });
  return Response.json({ token: await issueToken(user.id, 7) });
}
