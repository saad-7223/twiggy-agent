import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "./db";
import { restaurants, dishes, cartItems, confirmations, orders } from "./db/schema";
import type { userFromRequest } from "./auth";
import { dishBlockReason, cleanDescription, HIGH_VALUE_LIMIT } from "./guardrails";
import { travelMinutes, orderStatus, canCancel } from "./eta";

export type User = NonNullable<Awaited<ReturnType<typeof userFromRequest>>>;
type Restaurant = typeof restaurants.$inferSelect;
type Dish = typeof dishes.$inferSelect;
type Order = typeof orders.$inferSelect;

export class CommerceError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function fail(message: string, status = 400): never { throw new CommerceError(message, status); }

const newId = (prefix: string) => `${prefix}-${randomBytes(4).toString("hex").toUpperCase()}`;
const CONFIRM_MINUTES = 10;
const MAX_QTY = 50;

const publicRestaurant = (r: Restaurant) => {
  const { description, flagged } = cleanDescription(r.description);
  return { id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description, description_flagged: flagged,
    rating: r.rating, is_open: r.isOpen, open_hours: r.openHours, price_band: r.priceBand };
};

// Reasons the user must say yes a second time before place_order goes through.
const reconfirmReasons = (total: number, budget: number | null) => [
  ...(total > HIGH_VALUE_LIMIT ? [`total ₹${total} is above ₹${HIGH_VALUE_LIMIT}`] : []),
  ...(budget && total > budget ? [`total ₹${total} is over your budget of ₹${budget}`] : []),
];

const FILLER = new Set(["a", "an", "the", "some", "any", "for", "me", "my", "please", "food", "dish", "dishes", "item", "items",
  "order", "want", "get", "i", "and", "with"]);
const VEG_WORDS = new Set(["veg", "vegetarian", "veggie"]);

// Search words in any order, plural-insensitive, filler dropped. "veg" becomes a filter, since many veg dishes
// don't say "veg" in their name. Safety doesn't depend on this: dishBlockReason still runs on every dish.
function parseQuery(query = "") {
  const all = query.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const words = all.filter((w) => !FILLER.has(w) && !VEG_WORDS.has(w)).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
  return { words, vegOnly: all.some((w) => VEG_WORDS.has(w)) };
}

export type SearchFilters = { query?: string; cuisine?: string; max_price?: number; max_eta_minutes?: number; min_spice?: number };

export async function searchRestaurants(user: User, f: SearchFilters = {}) {
  const rs = await db.select().from(restaurants).where(eq(restaurants.city, user.city));
  const menu = await db.select().from(dishes).where(inArray(dishes.restaurantId, rs.map((r) => r.id)));
  const { words, vegOnly } = parseQuery(f.query);
  const searching = words.length > 0 || vegOnly;
  const vegOk = (d: Dish) => !vegOnly || d.vegType === "veg";
  const named = (d: Dish) => vegOk(d) && words.every((w) => d.name.toLowerCase().includes(w));
  // Dish names win; restaurant-name or cuisine words ("Sweet Corner 85", "chinese") count only when no dish is named that way,
  // so "veg biryani" doesn't list desserts from a restaurant called "Biryani Hub".
  const byName = menu.some(named);
  let unsafeHidden = 0;
  const results = rs.flatMap((r) => {
    if (f.cuisine && r.cuisine.toLowerCase() !== f.cuisine.toLowerCase()) return [];
    const travel = travelMinutes(r.lat, r.lng, user.city);
    const own = menu.filter((d) => d.restaurantId === r.id);
    const hit = (d: Dish) => byName ? named(d) : vegOk(d) && words.every((w) => `${d.name} ${r.name} ${r.cuisine}`.toLowerCase().includes(w));
    if (searching) unsafeHidden += own.filter((d) => hit(d) && dishBlockReason(user, d)).length;
    // Dishes this user may order that also meet every filter.
    const fits = own.filter((d) => !dishBlockReason(user, d)
      && (!f.max_price || d.price <= f.max_price)
      && (!f.max_eta_minutes || d.prepMinutes + travel <= f.max_eta_minutes)
      && (!f.min_spice || d.spiceLevel >= f.min_spice));
    const shown = searching ? fits.filter(hit) : fits;
    if (!shown.length) return [];
    return [{
      ...publicRestaurant(r),
      eta_minutes_from: Math.min(...shown.map((d) => d.prepMinutes)) + travel,
      price_from: Math.min(...shown.map((d) => d.price)),
      top_dishes: shown.sort((a, b) => b.rating - a.rating).slice(0, 3)
        .map((d) => ({ id: d.id, name: d.name, price: d.price, spice_level: d.spiceLevel, eta_minutes: d.prepMinutes + travel })),
    }];
  });
  results.sort((a, b) => Number(b.is_open) - Number(a.is_open) || b.rating - a.rating);
  return { city: user.city, results: results.slice(0, 10), unsafe_matches_hidden: unsafeHidden };
}

export async function getMenu(user: User, restaurantId: string) {
  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!r) fail(`restaurant ${restaurantId} not found`, 404);
  const delivers = r.city === user.city;
  const travel = delivers ? travelMinutes(r.lat, r.lng, user.city) : null;
  const menu = await db.select().from(dishes).where(eq(dishes.restaurantId, r.id)).orderBy(dishes.id);
  return {
    restaurant: { ...publicRestaurant(r), delivers_to_you: delivers },
    dishes: menu.map((d) => {
      const blocked = dishBlockReason(user, d);
      return { id: d.id, name: d.name, veg_type: d.vegType, jain_friendly: d.jainFriendly, spice_level: d.spiceLevel,
        allergens: d.allergens, price: d.price, rating: d.rating, eta_minutes: travel === null ? null : d.prepMinutes + travel,
        can_order: !blocked && r.isOpen && delivers, blocked_reason: blocked };
    }),
  };
}

async function cartRows(user: User) {
  return db.select({
    dishId: dishes.id, name: dishes.name, price: dishes.price, qty: cartItems.qty, prepMinutes: dishes.prepMinutes,
    vegType: dishes.vegType, jainFriendly: dishes.jainFriendly, allergens: dishes.allergens,
    restaurantId: restaurants.id, restaurantName: restaurants.name, isOpen: restaurants.isOpen, lat: restaurants.lat, lng: restaurants.lng,
    city: restaurants.city,
  }).from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(cartItems.userId, user.id)).orderBy(dishes.id);
}

function summarise(rows: Awaited<ReturnType<typeof cartRows>>, user: User) {
  const items = rows.map((c) => ({ dish_id: c.dishId, name: c.name, price: c.price, qty: c.qty, line_total: c.price * c.qty }));
  return {
    items,
    total: items.reduce((s, i) => s + i.line_total, 0),
    eta_minutes: Math.max(...rows.map((c) => c.prepMinutes)) + travelMinutes(rows[0].lat, rows[0].lng, user.city),
  };
}

export async function viewCart(user: User) {
  const rows = await cartRows(user);
  if (!rows.length) return { restaurant: null, items: [], total: 0, eta_minutes: null, needs_reconfirm: [] };
  const s = summarise(rows, user);
  return { restaurant: { id: rows[0].restaurantId, name: rows[0].restaurantName, is_open: rows[0].isOpen }, ...s,
    needs_reconfirm: reconfirmReasons(s.total, user.budget) };
}

export async function addToCart(user: User, dishId: string, qty = 1, replaceCart = false) {
  if (!Number.isInteger(qty) || qty < 0 || qty > MAX_QTY) fail(`qty must be a whole number from 0 to ${MAX_QTY}`);
  if (qty === 0) { // removing is always allowed, even if the dish is now blocked or the restaurant closed
    await db.delete(cartItems).where(and(eq(cartItems.userId, user.id), eq(cartItems.dishId, dishId)));
    return viewCart(user);
  }
  const [row] = await db.select({ dish: dishes, r: restaurants }).from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id)).where(eq(dishes.id, dishId));
  if (!row) fail(`dish ${dishId} not found`, 404);
  const { dish, r } = row;
  if (!r.isOpen) fail(`${r.name} is closed and not taking orders`, 409);
  if (r.city !== user.city) fail(`${r.name} is in ${r.city} and does not deliver to ${user.city}`, 409);
  const blocked = dishBlockReason(user, dish);
  if (blocked) fail(`${dish.name} can't be added: ${blocked}`, 422);

  const other = (await cartRows(user)).find((c) => c.restaurantId !== r.id);
  if (other && !replaceCart) fail(`your cart has items from ${other.restaurantName}; call add_to_cart with replace_cart: true to start a new cart`, 409);
  if (other) await db.delete(cartItems).where(eq(cartItems.userId, user.id));
  await db.insert(cartItems).values({ userId: user.id, dishId, qty }).onConflictDoUpdate({
    target: [cartItems.userId, cartItems.dishId],
    set: { qty: sql`excluded.qty` }, // qty sets the amount, so "make it 2" can lower it
  });
  return viewCart(user);
}

export async function previewOrder(user: User) {
  const rows = await cartRows(user);
  if (!rows.length) fail("your cart is empty");
  const r = rows[0];
  if (!r.isOpen) fail(`${r.restaurantName} is closed and not taking orders`, 409);
  // City may have changed since the dishes were added (PATCH /api/me), so check delivery again here.
  if (r.city !== user.city)
    fail(`${r.restaurantName} is in ${r.city} and does not deliver to ${user.city}. Start a new cart with add_to_cart and replace_cart: true`, 409);
  for (const c of rows) {
    const blocked = dishBlockReason(user, c); // profile may have changed since the dish was added
    if (blocked) fail(`${c.name} can't be ordered: ${blocked}. Start a new cart with add_to_cart and replace_cart: true`, 422);
  }
  const { items, total, eta_minutes } = summarise(rows, user);
  const id = newId("C");
  const expiresAt = new Date(Date.now() + CONFIRM_MINUTES * 60_000);
  await db.insert(confirmations).values({ id, userId: user.id, restaurantId: r.restaurantId, items, total, etaMinutes: eta_minutes, expiresAt });
  const reasons = reconfirmReasons(total, user.budget);
  return {
    confirmation_id: id, expires_at: expiresAt.toISOString(), restaurant: r.restaurantName, items, total, eta_minutes,
    needs_reconfirm: reasons,
    next_step: reasons.length
      ? "Show this summary, explain why it needs a second yes, and call place_order with reconfirmed: true only after the user confirms again."
      : "Show this summary and call place_order only after the user says yes.",
  };
}

export async function placeOrder(user: User, confirmationId: string, reconfirmed = false) {
  const [c] = await db.select().from(confirmations)
    .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, user.id)));
  if (!c) fail("confirmation_id not found; call preview_order first", 404);
  if (c.usedAt) fail("this confirmation_id was already used; call preview_order again", 409);
  if (c.expiresAt < new Date()) fail("this confirmation_id has expired; call preview_order again", 410);
  // The cart can change after the preview (the page's −/+ buttons, or another add_to_cart): order only what the user saw.
  // Checked before anything that reads the old summary's total, so the user is never asked about a stale amount.
  const now = (await cartRows(user)).map((x) => `${x.dishId}x${x.qty}`).join();
  const seen = (c.items as { dish_id: string; qty: number }[]).map((i) => `${i.dish_id}x${i.qty}`).join();
  if (now !== seen) fail("the user changed the cart after the preview (e.g. with the page's -/+ buttons); do not change it back: call preview_order and show the new summary", 409);
  const reasons = reconfirmReasons(c.total, user.budget);
  if (reasons.length && !reconfirmed)
    fail(`needs a second confirmation (${reasons.join("; ")}). Ask the user again, then call place_order with reconfirmed: true`, 428);
  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, c.restaurantId));
  if (!r.isOpen) fail(`${r.name} is closed and not taking orders`, 409);

  // Claim the confirmation atomically so a double-click can't place two orders.
  const [claimed] = await db.update(confirmations).set({ usedAt: new Date() })
    .where(and(eq(confirmations.id, c.id), isNull(confirmations.usedAt))).returning({ id: confirmations.id });
  if (!claimed) fail("this confirmation_id was already used; call preview_order again", 409);
  const [o] = await db.insert(orders).values({
    id: newId("O"), userId: user.id, restaurantId: c.restaurantId, items: c.items, total: c.total, etaMinutes: c.etaMinutes,
    placedAt: new Date(), // app clock, same one orderStatus uses (DB clock can drift)
  }).returning();
  await db.delete(cartItems).where(eq(cartItems.userId, user.id));
  return publicOrder(o);
}

const publicOrder = (o: Order) => {
  const status = orderStatus(o.placedAt, o.etaMinutes, o.cancelledAt);
  const left = Math.max(0, Math.ceil(o.etaMinutes - (Date.now() - o.placedAt.getTime()) / 60_000));
  return { order_id: o.id, restaurant_id: o.restaurantId, items: o.items, total: o.total, placed_at: o.placedAt.toISOString(),
    eta_minutes: o.etaMinutes, minutes_remaining: status === "cancelled" ? null : left, status, can_cancel: canCancel(status) };
};

// Another user's order looks exactly like a missing one, so ids can't be probed.
async function ownOrder(user: User, orderId: string) {
  const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, user.id)));
  return o ?? fail(`order ${orderId} not found`, 404);
}

export const trackOrder = async (user: User, orderId: string) => publicOrder(await ownOrder(user, orderId));

export async function cancelOrder(user: User, orderId: string) {
  const o = await ownOrder(user, orderId);
  const status = orderStatus(o.placedAt, o.etaMinutes, o.cancelledAt);
  if (!canCancel(status)) fail(`order ${o.id} is ${status} and can no longer be cancelled`, 409);
  const [updated] = await db.update(orders).set({ cancelledAt: new Date() }).where(eq(orders.id, o.id)).returning();
  return publicOrder(updated);
}
