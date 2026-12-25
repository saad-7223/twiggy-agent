import { userFromRequest } from "./auth";
import { CommerceError, type User } from "./commerce";

// Runs fn for the logged-in user; turns a missing token into 401 and CommerceError into its status code.
export async function withUser(req: Request, fn: (user: User) => Promise<unknown>) {
  const user = await userFromRequest(req);
  if (!user) return Response.json({ error: "missing or invalid token" }, { status: 401 });
  try {
    return Response.json(await fn(user));
  } catch (e) {
    if (e instanceof CommerceError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

export const readJson = (req: Request) => req.json().catch(() => ({}));
