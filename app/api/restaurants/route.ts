import { withUser } from "@/lib/api";
import { searchRestaurants } from "@/lib/commerce";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const num = (k: string) => (sp.get(k) ? Number(sp.get(k)) : undefined);
  return withUser(req, (u) => searchRestaurants(u, {
    query: sp.get("query") ?? undefined, cuisine: sp.get("cuisine") ?? undefined,
    max_price: num("max_price"), max_eta_minutes: num("max_eta_minutes"), min_spice: num("min_spice"),
  }));
}
