import { withUser } from "@/lib/api";
import { trackOrder } from "@/lib/commerce";

export async function GET(req: Request, ctx: RouteContext<"/api/orders/[id]">) {
  const { id } = await ctx.params;
  return withUser(req, (u) => trackOrder(u, id));
}
