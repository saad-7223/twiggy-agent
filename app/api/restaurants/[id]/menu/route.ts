import { withUser } from "@/lib/api";
import { getMenu } from "@/lib/commerce";

export async function GET(req: Request, ctx: RouteContext<"/api/restaurants/[id]/menu">) {
  const { id } = await ctx.params;
  return withUser(req, (u) => getMenu(u, id));
}
