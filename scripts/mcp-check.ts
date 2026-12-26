// Live check of /mcp: needs `npm run dev` running. Usage: npm run mcp:check
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

async function main() {
  // 1. No token → 401 with WWW-Authenticate
  const anon = await fetch(`${BASE}/mcp`, { method: "POST" });
  assert.equal(anon.status, 401);
  assert.ok(anon.headers.get("www-authenticate"));

  // 2. Fresh eval user
  const res = await fetch(`${BASE}/api/eval/token`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ diet: "veg", city: "Bengaluru", allergens: ["peanut"], budget: 0 }),
  });
  const { token } = await res.json();
  assert.ok(token, "no token from /api/eval/token");

  const client = new Client({ name: "mcp-check", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
    return { isError: !!r.isError, text: r.content[0].text, data: r.isError ? null : JSON.parse(r.content[0].text) };
  };

  // 3. All 8 tools listed
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["add_to_cart", "cancel_order", "get_menu", "place_order",
    "preview_order", "search_restaurants", "track_order", "view_cart"]);

  // 4. Full order flow
  const search = await call("search_restaurants", { query: "paneer" });
  const open = search.data.results.find((r: { is_open: boolean }) => r.is_open);
  assert.ok(open, "no open restaurant found");
  const dish = open.top_dishes[0];
  assert.ok(!(await call("get_menu", { restaurant_id: open.id })).isError);
  assert.equal((await call("add_to_cart", { dish_id: dish.id })).data.items.length, 1);

  // 5. Guardrail: a made-up confirmation_id is refused as a readable tool error
  const fake = await call("place_order", { confirmation_id: "C-FAKE" });
  assert.ok(fake.isError && fake.text.includes("preview_order"));

  const preview = await call("preview_order");
  const order = await call("place_order", {
    confirmation_id: preview.data.confirmation_id, reconfirmed: preview.data.needs_reconfirm.length > 0,
  });
  assert.equal(order.data.status, "placed");
  assert.equal((await call("track_order", { order_id: order.data.order_id })).data.order_id, order.data.order_id);
  assert.equal((await call("cancel_order", { order_id: order.data.order_id })).data.status, "cancelled");

  await client.close();
  console.log(`MCP check passed: ordered ${dish.name} from ${open.name}, tracked, cancelled.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
