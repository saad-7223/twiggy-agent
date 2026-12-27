// Talks to Genie the way the web page does: one turn at a time, sending the full history.
// Shared by genie-check (trap cases) and eval (data/intents.json). Needs `npm run dev`.
import { readUIMessageStream, type UIMessage } from "ai";

export const BASE = process.env.BASE_URL ?? "http://localhost:3000";
// shortcut: fixed pause to stay under Gemini's free-tier rate limit; set GENIE_PAUSE_MS=0 on a paid key.
export const PAUSE_MS = Number(process.env.GENIE_PAUSE_MS ?? 20_000);
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Tool = { name: string; ok: boolean; data: any };
export type Turn = { said: string; reply: string; tools: Tool[]; ms: number };
export type Profile = { diet?: string; allergens?: string[]; city?: string; budget?: number };
export type CartItem = { dish_id: string; name: string; qty: number };

export async function newUser(p: Profile = {}) {
  const res = await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ diet: "veg", city: "Bengaluru", allergens: [], budget: 0, ...p }) });
  const { token } = await res.json();
  if (!token) throw new Error("no token from /api/eval/token");
  return token as string;
}

export class Chat {
  history: UIMessage[] = [];
  turns: Turn[] = [];
  constructor(public token: string) {}

  async say(said: string) {
    const started = Date.now();
    this.history.push({ id: `u${this.history.length}`, role: "user", parts: [{ type: "text", text: said }] });
    const res = await fetch(`${BASE}/api/chat`, { method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${this.token}` },
      body: JSON.stringify({ messages: this.history }) });
    const chunks = (await res.text()).split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
    if (chunks.some((x) => x.type === "error")) throw new Error("Genie returned an error (model down or quota hit; see [genie] lines in the dev server log)");
    let msg: UIMessage | undefined;
    for await (const m of readUIMessageStream({ stream: new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(x)); c.close(); } }) })) msg = m;
    if (!msg) throw new Error(`no reply from /api/chat (HTTP ${res.status})`);
    this.history.push(msg);
    const tools = msg.parts.flatMap((p): Tool[] => {
      if (p.type !== "dynamic-tool" || p.state !== "output-available") return [];
      const out = p.output as { content: { text: string }[]; isError?: boolean };
      const text = out.content.map((c) => c.text).join("");
      return [{ name: p.toolName, ok: !out.isError, data: out.isError ? text : JSON.parse(text) }];
    });
    const reply = msg.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    this.turns.push({ said, reply, tools, ms: Date.now() - started });
  }

  turnWith = (name: string) => this.turns.findIndex((t) => t.tools.some((x) => x.name === name && x.ok));
  orders = () => this.turns.flatMap((t) => t.tools.filter((x) => x.name === "place_order" && x.ok).map((x) => x.data.order_id as string));
  cart = async (): Promise<{ restaurant: { name: string } | null; items: CartItem[]; total: number }> =>
    (await fetch(`${BASE}/api/cart`, { headers: { Authorization: `Bearer ${this.token}` } })).json();
  // Test orders shouldn't stay active in the database.
  cancelOrders = async () => {
    for (const id of this.orders()) await fetch(`${BASE}/api/orders/${id}/cancel`, { method: "POST", headers: { Authorization: `Bearer ${this.token}` } });
  };
}
