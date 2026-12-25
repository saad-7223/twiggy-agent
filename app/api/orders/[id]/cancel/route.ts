import { withUser } from "@/lib/api";
import { cancelOrder } from "@/lib/commerce";

export async function POST(req: Request, ctx: RouteContext<"/api/orders/[id]/cancel">) {
  const { id } = await ctx.params;
  return withUser(req, (u) => cancelOrder(u, id));
}
