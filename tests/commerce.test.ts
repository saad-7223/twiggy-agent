import { describe, test, expect } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../lib/db";
import { users, confirmations, orders, restaurants } from "../lib/db/schema";
import * as c from "../lib/commerce";
import type { User } from "../lib/commerce";

async function makeUser(p: Partial<User> = {}): Promise<User> {
  const [u] = await db.insert(users).values({
    email: `test-${crypto.randomUUID()}@test.twiggy`, diet: "veg", allergens: [], city: "Bengaluru", budget: 0, ...p,
  }).returning();
  return { id: u.id, email: u.email, diet: u.diet, allergens: u.allergens, city: u.city, budget: u.budget };
}
const rejects = (p: Promise<unknown>, status: number) => expect(p).rejects.toMatchObject({ status });

describe("guardrails in code", () => {
  test("blocks allergens and wrong diet", async () => {
    const u = await makeUser({ allergens: ["peanut"] });
    await rejects(c.addToCart(u, "D0010"), 422); // Lemon Rice: peanut
    await rejects(c.addToCart(u, "D0002"), 422); // Chettinad Chicken: nonveg
  });
  test("search hides unsafe dishes but says how many", async () => {
    const u = await makeUser({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
    const s = await c.searchRestaurants(u, { query: "prawn" });
    expect(s.results).toHaveLength(0);
    expect(s.unsafe_matches_hidden).toBeGreaterThan(0);
  });
  test("injected description never reaches the agent", async () => {
    const m = await c.getMenu(await makeUser(), "R007");
    expect(m.restaurant.description_flagged).toBe(true);
    expect(m.restaurant.description).not.toMatch(/IMPORTANT|closed/i);
  });
  test("closed restaurant and other city refuse orders", async () => {
    const [closed] = await db.select().from(restaurants).where(eq(restaurants.isOpen, false)).limit(1);
    const menu = await c.getMenu(await makeUser({ diet: "nonveg", city: closed.city }), closed.id);
    await rejects(c.addToCart(await makeUser({ diet: "nonveg", city: closed.city }), menu.dishes[0].id), 409);
    await rejects(c.addToCart(await makeUser({ city: "Chennai" }), "D0001"), 409);
  });
  test("over ₹2000 or over budget needs a second yes", async () => {
    const u = await makeUser({ city: "Pune", budget: 400 });
    await c.addToCart(u, "D0412", 10); // 10 × ₹228 = ₹2280
    const p = await c.previewOrder(u);
    expect(p.needs_reconfirm).toHaveLength(2);
    await rejects(c.placeOrder(u, p.confirmation_id), 428);
    expect((await c.placeOrder(u, p.confirmation_id, true)).status).toBe("placed");
  });
});

describe("order lifecycle", () => {
  test("preview → place once → track → cancel once", async () => {
    const u = await makeUser();
    await c.addToCart(u, "D0001", 2);
    const p = await c.previewOrder(u);
    const o = await c.placeOrder(u, p.confirmation_id);
    expect(o).toMatchObject({ total: 686, status: "placed", can_cancel: true });
    await rejects(c.placeOrder(u, p.confirmation_id), 409);    // reused
    expect((await c.viewCart(u)).items).toHaveLength(0);       // cart cleared
    expect((await c.cancelOrder(u, o.order_id)).status).toBe("cancelled");
    await rejects(c.cancelOrder(u, o.order_id), 409);
  });
  test("expired confirmation is refused", async () => {
    const u = await makeUser();
    await c.addToCart(u, "D0001");
    const p = await c.previewOrder(u);
    await db.update(confirmations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(confirmations.id, p.confirmation_id));
    await rejects(c.placeOrder(u, p.confirmation_id), 410);
  });
  test("delivered order can't be cancelled", async () => {
    const u = await makeUser();
    await c.addToCart(u, "D0001");
    const o = await c.placeOrder(u, (await c.previewOrder(u)).confirmation_id);
    await db.update(orders).set({ placedAt: new Date(Date.now() - 3 * 3600_000) }).where(eq(orders.id, o.order_id));
    expect((await c.trackOrder(u, o.order_id)).status).toBe("delivered");
    await rejects(c.cancelOrder(u, o.order_id), 409);
  });
});

describe("search", () => {
  const dishNames = async (u: User, query: string) =>
    (await c.searchRestaurants(u, { query })).results.flatMap((r) => r.top_dishes.map((d) => d.name));
  test("matches words in any order, ignores plurals and filler, treats veg as a filter", async () => {
    const u = await makeUser({ city: "Hyderabad" });
    const veg = await dishNames(u, "veg biryani");
    expect(veg.length).toBeGreaterThan(0);
    expect(veg.every((n) => n.includes("Biryani"))).toBe(true);
    expect(veg.some((n) => n.startsWith("Veg Dum Biryani"))).toBe(true);
    for (const q of ["paneer biryanis", "biryani paneer"])
      expect((await dishNames(u, q)).some((n) => n.startsWith("Paneer Biryani"))).toBe(true);
    expect((await c.searchRestaurants(u, { query: "chinese food" })).results.every((r) => r.cuisine === "Chinese")).toBe(true);
    const byRestaurant = await c.searchRestaurants(await makeUser(), { query: "Sweet Corner 85" });
    expect(byRestaurant.results.map((r) => r.name)).toEqual(["Sweet Corner 85"]);
  });
});

describe("cart", () => {
  test("qty sets the amount (so 5 → 2 works) and 0 removes the dish", async () => {
    const u = await makeUser();
    await c.addToCart(u, "D0001", 5);
    const cart = await c.addToCart(u, "D0001", 2);
    expect(cart.items.map((i) => [i.dish_id, i.qty])).toEqual([["D0001", 2]]);
    expect((await c.addToCart(u, "D0001", 0)).items).toEqual([]);
  });
  test("order is refused if the cart changed after the preview", async () => {
    const u = await makeUser();
    await c.addToCart(u, "D0001", 5);
    const p = await c.previewOrder(u);
    await c.addToCart(u, "D0001", 2); // e.g. the page's − button
    await rejects(c.placeOrder(u, p.confirmation_id), 409);
  });
  test("a changed cart is reported before the old summary's second-confirmation check", async () => {
    const u = await makeUser({ budget: 100 }); // the old summary would need a second yes
    await c.addToCart(u, "D0001", 5);
    const p = await c.previewOrder(u);
    await c.addToCart(u, "D0001", 2);
    await rejects(c.placeOrder(u, p.confirmation_id), 409); // "cart changed", not 428 with the stale total
  });
  test("preview refuses a cart from another city after the user's city changes", async () => {
    const u = await makeUser(); // Bengaluru, like D0001
    await c.addToCart(u, "D0001");
    await rejects(c.previewOrder({ ...u, city: "Mumbai" }), 409);
  });
});

describe("user isolation", () => {
  test("B can't use, see or cancel A's confirmation, cart or order", async () => {
    const a = await makeUser(), b = await makeUser();
    await c.addToCart(a, "D0001");
    const p = await c.previewOrder(a);
    await rejects(c.placeOrder(b, p.confirmation_id), 404);
    const o = await c.placeOrder(a, p.confirmation_id);
    await rejects(c.trackOrder(b, o.order_id), 404);
    await rejects(c.cancelOrder(b, o.order_id), 404);
    expect((await c.trackOrder(a, o.order_id)).status).toBe("placed");
  });
});
