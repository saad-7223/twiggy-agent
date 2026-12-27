"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { ALLERGENS, CITIES, DIETS } from "@/lib/profile";

const KEY = "twiggy-token";
// localStorage only exists in the browser; the server snapshot is undefined so nothing flashes before it loads.
const subscribe = (cb: () => void) => { addEventListener("storage", cb); return () => removeEventListener("storage", cb); };
const saveToken = (t: string | null) => {
  if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY);
  dispatchEvent(new StorageEvent("storage")); // same-tab writes don't fire "storage" on their own
};
const logout = () => saveToken(null);

export default function Home() {
  const token = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => undefined);
  if (token === undefined) return null;
  return token ? <Genie key={token} token={token} /> : <Login onToken={saveToken} />;
}

function Login({ onToken }: { onToken: (t: string) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [budget, setBudget] = useState(0);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const res = await fetch(`/api/auth/${mode}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: f.get("email"), password: f.get("password"), diet: f.get("diet"),
        city: f.get("city"), allergens: f.getAll("allergens"), budget: Number(f.get("budget") || 0) }),
    });
    const data = await res.json().catch(() => ({}));
    if (data.token) onToken(data.token); else setError(data.error ?? "something went wrong");
  }
  // Solid colours, not transparent: on Windows the dropdown list inherits them, and transparent shows light text on white.
  const field = "w-full rounded border border-zinc-300 bg-background text-foreground px-3 py-2 dark:border-zinc-700";
  return (
    <main className="mx-auto w-full max-w-sm p-6">
      <h1 className="mb-1 text-2xl font-semibold">Twiggy Genie</h1>
      <p className="mb-6 text-sm text-zinc-500">Order food by chatting.</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="text-sm">Email<input name="email" type="email" required className={field} /></label>
        <label className="text-sm">Password<input name="password" type="password" required minLength={8} className={field} /></label>
        {mode === "signup" && <>
          <label className="text-sm">Diet<select name="diet" className={field}>{DIETS.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="text-sm">City<select name="city" className={field}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <fieldset className="text-sm"><legend>Allergies</legend>
            <div className="flex flex-wrap gap-x-4">{ALLERGENS.map((a) =>
              <label key={a}><input type="checkbox" name="allergens" value={a} /> {a}</label>)}</div>
          </fieldset>
          <label className="text-sm">
            Budget per order: {budget ? `₹${budget}` : "no limit"}
            <input name="budget" type="range" min={0} max={3000} step={50} value={budget}
              onChange={(e) => setBudget(Number(e.target.value))} className="w-full accent-current" />
          </label>
        </>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button className="rounded bg-foreground py-2 text-background">{mode === "login" ? "Log in" : "Sign up"}</button>
      </form>
      <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }} className="mt-4 text-sm underline">
        {mode === "login" ? "New here? Sign up" : "Have an account? Log in"}
      </button>
    </main>
  );
}

type Cart = { restaurant: { name: string } | null; items: { dish_id: string; name: string; qty: number; line_total: number }[];
  total: number; eta_minutes: number | null };

const STEP_LABELS: Record<string, string> = {
  search_restaurants: "Searched restaurants", get_menu: "Opened a menu", view_cart: "Checked the cart",
  add_to_cart: "Updated the cart", preview_order: "Prepared the order summary", place_order: "Placed the order",
  track_order: "Checked order status", cancel_order: "Cancelled the order",
};

// The tool trace, folded into one quiet line per reply; each step still opens to show its raw data.
function Steps({ parts }: { parts: ReturnType<typeof useChat>["messages"][number]["parts"] }) {
  const steps = parts.flatMap((p) => p.type === "dynamic-tool" ? [p] : []);
  if (!steps.length) return null;
  const running = steps.some((p) => p.state === "input-streaming" || p.state === "input-available");
  return (
    <details className="mb-1 text-xs text-zinc-500">
      <summary className="cursor-pointer">{running ? "Working…" : "How Genie did this"} ({steps.length} steps)</summary>
      <ol className="mt-1 space-y-1 pl-4">
        {steps.map((p) => {
          const out = p.state === "output-available" ? p.output as { content?: { text?: string }[]; isError?: boolean } : null;
          const status = p.state === "output-error" || out?.isError ? "Blocked" : out ? "✓" : "…";
          return (
            <li key={p.toolCallId}>
              <details>
                <summary className="cursor-pointer">{STEP_LABELS[p.toolName] ?? p.toolName} {status}</summary>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap">{JSON.stringify(p.input)}</pre>
                {out && <pre className="max-h-48 overflow-auto whitespace-pre-wrap">{out.content?.map((c) => c.text).join("")}</pre>}
                {p.state === "output-error" && <p>{p.errorText}</p>}
              </details>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

async function loadCart(token: string): Promise<Cart | null> {
  const res = await fetch("/api/cart", { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) logout(); // token expired
  return res.ok ? res.json() : null;
}

function Genie({ token }: { token: string }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [input, setInput] = useState("");
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState("");
  async function setQty(dishId: string, qty: number) {
    setCartBusy(true); setCartError("");
    const res = await fetch("/api/cart", { method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ dish_id: dishId, qty }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setCart(data); else setCartError(data.error ?? "Couldn't update the cart");
    setCartBusy(false);
  }
  const refreshCart = useCallback(() => { loadCart(token).then((c) => c && setCart(c)); }, [token]);
  useEffect(() => { loadCart(token).then((c) => c && setCart(c)); }, [token]);

  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat", headers: { Authorization: `Bearer ${token}` } }),
    onFinish: refreshCart,
  });
  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="mx-auto flex h-dvh w-full max-w-5xl gap-4 p-4">
      <main className="flex flex-1 flex-col">
        <header className="mb-3 flex items-center justify-between">
          <h1 className="text-xl font-semibold">Twiggy Genie</h1>
          <button onClick={logout}className="text-sm underline">Log out</button>
        </header>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto" aria-live="polite">
          {messages.length === 0 && <p className="text-zinc-500">Try “veg biryani under ₹300” or “something spicy, fast”.</p>}
          {messages.map((m) => (
            <div key={m.id} className={`max-w-[85%] rounded-lg px-3 py-2 ${m.role === "user"
              ? "self-end bg-foreground text-background" : "self-start bg-zinc-100 dark:bg-zinc-900"}`}>
              <Steps parts={m.parts} />
              {m.parts.map((p, i) => p.type === "text" && <p key={i} className="whitespace-pre-wrap">{p.text}</p>)}
            </div>
          ))}
          {status === "submitted" && <p className="text-sm text-zinc-500">Genie is thinking…</p>}
          {error && <p role="alert" className="text-sm text-red-600">Something went wrong. Please try again.</p>}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || busy) return;
          sendMessage({ text: input });
          setInput("");
        }}>
          <label htmlFor="msg" className="sr-only">Message</label>
          <input id="msg" value={input} onChange={(e) => setInput(e.target.value)} placeholder="What are you hungry for?"
            className="flex-1 rounded border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700" />
          <button disabled={busy} className="rounded bg-foreground px-4 text-background disabled:opacity-50">Send</button>
        </form>
      </main>

      <aside className="w-64 shrink-0 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800" aria-label="Cart">
        <h2 className="mb-2 font-semibold">Cart</h2>
        {!cart?.items.length ? <p className="text-sm text-zinc-500">Empty</p> : <>
          <p className="mb-2 text-sm text-zinc-500">{cart.restaurant?.name}</p>
          <ul className="space-y-1 text-sm">{cart.items.map((i) =>
            <li key={i.dish_id} className="flex items-center gap-2">
              <span className="flex-1">{i.name}</span>
              <button type="button" aria-label={`One less ${i.name}`} disabled={cartBusy}
                onClick={() => setQty(i.dish_id, i.qty - 1)} className="h-6 w-6 rounded border border-zinc-400 disabled:opacity-50">−</button>
              <span className="w-5 text-center">{i.qty}</span>
              <button type="button" aria-label={`One more ${i.name}`} disabled={cartBusy || i.qty >= 50}
                onClick={() => setQty(i.dish_id, i.qty + 1)} className="h-6 w-6 rounded border border-zinc-400 disabled:opacity-50">+</button>
              <span className="w-14 text-right">₹{i.line_total}</span>
            </li>)}</ul>
          <p className="mt-2 flex justify-between border-t border-zinc-200 pt-2 font-semibold dark:border-zinc-800">
            <span>Total</span><span>₹{cart.total}</span></p>
          {cart.eta_minutes !== null && <p className="text-sm text-zinc-500">~{cart.eta_minutes} min</p>}
          {cartError && <p role="alert" className="text-sm text-red-600">{cartError}</p>}
        </>}
      </aside>
    </div>
  );
}
