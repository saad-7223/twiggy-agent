import { withUser, readJson } from "@/lib/api";
import { placeOrder } from "@/lib/commerce";

export async function POST(req: Request) {
  const b = await readJson(req);
  return withUser(req, (u) => placeOrder(u, String(b.confirmation_id ?? ""), b.reconfirmed === true));
}
