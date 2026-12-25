import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { eq, and, gt } from "drizzle-orm";
import { db } from "./db";
import { users, tokens } from "./db/schema";

const TOKEN_DAYS = 30;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 64));
}

export async function issueToken(userId: number, days = TOKEN_DAYS) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(tokens).values({ hash: sha256(token), userId, expiresAt: new Date(Date.now() + days * 864e5) });
  return token;
}

// The user behind a "Bearer <token>" header, or null. Never returns the password hash.
export async function userFromRequest(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const [user] = await db
    .select({ id: users.id, email: users.email, diet: users.diet, allergens: users.allergens, city: users.city, budget: users.budget })
    .from(tokens).innerJoin(users, eq(tokens.userId, users.id))
    .where(and(eq(tokens.hash, sha256(token)), gt(tokens.expiresAt, new Date())));
  return user ?? null;
}
