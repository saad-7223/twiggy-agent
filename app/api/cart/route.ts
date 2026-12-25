import { withUser, readJson } from "@/lib/api";
import { viewCart, addToCart } from "@/lib/commerce";

export const GET = (req: Request) => withUser(req, viewCart);

export async function POST(req: Request) {
  const b = await readJson(req);
  return withUser(req, (u) => addToCart(u, String(b.dish_id ?? ""), b.qty === undefined ? 1 : Number(b.qty), b.replace_cart === true));
}
