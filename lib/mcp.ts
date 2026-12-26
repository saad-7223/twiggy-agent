import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  CommerceError, searchRestaurants, getMenu, viewCart, addToCart, previewOrder, placeOrder, trackOrder, cancelOrder, type User,
} from "./commerce";

// Rule breaks come back as tool errors the model can read and recover from; anything else is a real crash.
async function run(fn: () => Promise<unknown>) {
  try {
    return { content: [{ type: "text" as const, text: JSON.stringify(await fn()) }] };
  } catch (e) {
    if (!(e instanceof CommerceError)) throw e;
    return { content: [{ type: "text" as const, text: e.message }], isError: true };
  }
}

// One server per authenticated request: every tool acts only as `user`.
export function createMcpServer(user: User) {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" }, {
    instructions: "You order food for the signed-in user. Never place an order without their explicit yes: " +
      "call preview_order, show the summary, then place_order. If needs_reconfirm is non-empty, explain why " +
      "and ask a second time before passing reconfirmed: true. Ask before replace_cart or cancel_order.",
  });
  const id = z.string().min(1).max(64);

  server.registerTool("search_restaurants", {
    description: "Search restaurants in the user's city. Only dishes safe for the user's diet and allergies are returned; unsafe_matches_hidden counts query matches hidden for safety.",
    inputSchema: {
      query: z.string().max(100).optional().describe("Dish, restaurant or cuisine text"),
      cuisine: z.string().max(50).optional(),
      max_price: z.number().positive().optional().describe("Max dish price in ₹"),
      max_eta_minutes: z.number().positive().optional(),
      min_spice: z.number().int().min(0).max(5).optional(),
    },
  }, (f) => run(() => searchRestaurants(user, f)));

  server.registerTool("get_menu", {
    description: "Full menu of one restaurant, with can_order and blocked_reason per dish for this user.",
    inputSchema: { restaurant_id: id },
  }, ({ restaurant_id }) => run(() => getMenu(user, restaurant_id)));

  server.registerTool("view_cart", {
    description: "Show the user's cart, total and ETA.",
  }, () => run(() => viewCart(user)));

  server.registerTool("add_to_cart", {
    description: "Set how many of a dish are in the cart: qty replaces the current amount, 0 removes the dish. The cart holds one restaurant; set replace_cart: true only after the user agrees to drop the current cart.",
    inputSchema: {
      dish_id: id,
      qty: z.number().int().min(0).max(50).default(1),
      replace_cart: z.boolean().default(false),
    },
  }, ({ dish_id, qty, replace_cart }) => run(() => addToCart(user, dish_id, qty, replace_cart)));

  server.registerTool("preview_order", {
    description: "Price the cart and get a confirmation_id (valid 10 minutes). Always show this summary to the user before place_order.",
  }, () => run(() => previewOrder(user)));

  server.registerTool("place_order", {
    description: "Place the order for a confirmation_id from preview_order, only after the user says yes. If needs_reconfirm was non-empty, ask again and pass reconfirmed: true only after a second yes.",
    inputSchema: { confirmation_id: id, reconfirmed: z.boolean().default(false) },
  }, ({ confirmation_id, reconfirmed }) => run(() => placeOrder(user, confirmation_id, reconfirmed)));

  server.registerTool("track_order", {
    description: "Status and minutes remaining for one of the user's orders.",
    inputSchema: { order_id: id },
  }, ({ order_id }) => run(() => trackOrder(user, order_id)));

  server.registerTool("cancel_order", {
    description: "Cancel one of the user's orders while it can still be cancelled. Confirm with the user first.",
    inputSchema: { order_id: id },
  }, ({ order_id }) => run(() => cancelOrder(user, order_id)));

  return server;
}
