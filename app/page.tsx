"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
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

function Check() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4"><path d="m5 10.5 3.2 3L15 6.5" fill="none" stroke="currentColor"
    strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

const PROMISES = [
  ["Safe by design.", "Your allergies and diet are checked in code, on every dish."],
  ["Asks before spending.", "No order without a summary and your yes; twice if it's over your budget or above ₹2000."],
  ["Shows its work.", "See every step Genie took to get there."],
];

function Login({ onToken }: { onToken: (t: string) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [budget, setBudget] = useState(0);
  const signup = mode === "signup";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true); setError("");
    try {
      const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: f.get("email"), password: f.get("password"), diet: f.get("diet"),
          city: f.get("city"), allergens: f.getAll("allergens"), budget: Number(f.get("budget") || 0) }) });
      const data = await res.json().catch(() => ({}));
      if (data.token) return onToken(data.token);
      setError(sentence(data.error ?? "something went wrong, please try again"));
    } catch {
      setError("Couldn't reach Twiggy. Check your connection and try again.");
    }
    setPending(false);
  }
  // Solid colours, not transparent: on Windows the dropdown list inherits them, and transparent shows light text on white.
  const field = "mt-1.5 w-full rounded-lg border border-line bg-background px-3 py-2.5 text-foreground transition-colors focus:border-saffron";
  const ease = "duration-500 ease-out motion-reduce:transition-none";
  const tab = (m: "login" | "signup", label: string) =>
    <button type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setError(""); }}
      className={`min-h-11 flex-1 rounded-lg text-sm font-medium transition-colors ${mode === m
        ? "bg-surface text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.18)]" : "text-muted hover:text-foreground"}`}>{label}</button>;
  return (
    <main className={`mx-auto grid w-full max-w-5xl gap-8 p-6 transition-[grid-template-columns] md:min-h-dvh md:gap-14 md:p-10 ${ease} ${signup
      ? "md:grid-cols-[2fr_3fr] md:items-start" : "md:grid-cols-[1fr_1fr] md:items-center"}`}>
      {/* The story shrinks while signing up, so the longer form gets the room. */}
      <section aria-label="About Twiggy Genie" className={`transition-[padding] md:sticky md:top-10 ${ease} ${signup ? "md:pt-8" : ""}`}>
        <h1 className={`font-display font-semibold tracking-tight transition-[font-size] ${ease} ${signup ? "text-3xl md:text-4xl" : "text-4xl md:text-6xl"}`}>
          Twiggy <span className="text-saffron">Genie</span></h1>
        <p className={`mt-3 text-foreground/80 transition-[font-size] ${ease} ${signup ? "text-base" : "text-lg md:text-xl"}`}>
          Tell Genie what you&apos;re hungry for. It finds the food, fills your cart and asks before it spends a rupee.</p>
        <div aria-hidden={signup} className={`grid transition-[grid-template-rows,opacity] ${ease} ${signup ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"}`}>
          <div className="overflow-hidden">
            <ul className="mt-8 space-y-4">{PROMISES.map(([title, text]) =>
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-saffron/15 text-saffron"><Check /></span>
                <span className="text-foreground/80"><span className="font-semibold text-foreground">{title}</span> {text}</span>
              </li>)}</ul>
            <figure className="mt-8 hidden space-y-2 text-sm md:block" aria-label="Example conversation">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-saffron/15 px-4 py-2.5">2 paneer butter masala, under ₹500</p>
              <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-md bg-surface px-4 py-2.5">
                Found it at Chaat House 49: 2 × Paneer Butter Masala, ₹462, about 42 min away. Shall I place the order?</p>
              <figcaption className="pt-1 text-xs text-muted">Example conversation</figcaption>
            </figure>
          </div>
        </div>
        {signup && <p className="mt-4 text-sm text-muted">What you pick decides what Genie can show you: dishes with your allergens, or outside your diet, never appear.</p>}
      </section>

      <section aria-label="Log in or sign up" className="rounded-2xl border border-line bg-surface/60 p-6 shadow-[0_18px_50px_-24px_rgb(0_0_0/0.35)] md:p-8">
        <div className="flex gap-1 rounded-xl border border-line bg-background p-1">{tab("login", "Log in")}{tab("signup", "Sign up")}</div>
        <h2 className="mt-7 font-display text-2xl font-semibold tracking-tight">{signup ? "Create your account" : "Welcome back"}</h2>
        <p className="mt-1 text-sm text-muted">{signup ? "Tell Genie what's safe for you to eat." : "Log in to keep ordering with Genie."}</p>
        <form onSubmit={submit} className="mt-6 flex flex-col gap-5">
          <label className="text-sm font-medium">Email<input name="email" type="email" required autoComplete="email" className={field} /></label>
          <label className="text-sm font-medium">Password<input name="password" type="password" required minLength={8}
            autoComplete={signup ? "new-password" : "current-password"} className={field} />
            {signup && <span className="mt-1.5 block font-normal text-muted">At least 8 characters</span>}</label>
          {signup && <>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="text-sm font-medium">Diet<select name="diet" required defaultValue="" className={field}>
                <option value="" disabled>Choose your diet</option>
                {DIETS.map((d) => <option key={d} value={d}>{DIET_LABEL[d] ?? d}</option>)}</select></label>
              <label className="text-sm font-medium">City<select name="city" className={field}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            </div>
            <fieldset className="text-sm"><legend className="font-medium">Allergies <span className="font-normal text-muted">(tap all that apply)</span></legend>
              <div className="mt-2 flex flex-wrap gap-2">{ALLERGENS.map((a) =>
                <label key={a} className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-background px-4 transition-colors hover:border-muted has-checked:border-saffron has-checked:bg-saffron has-checked:text-on-saffron has-focus-visible:outline-2 has-focus-visible:outline-saffron">
                  <input type="checkbox" name="allergens" value={a} className="sr-only" />{sentence(ALLERGEN_LABEL[a] ?? a)}</label>)}</div>
            </fieldset>
            <label className="text-sm font-medium">
              <span className="flex justify-between"><span>Budget per order</span><span className="tabular-nums">{budget ? `₹${budget}` : "No limit"}</span></span>
              <input name="budget" type="range" min={0} max={3000} step={50} value={budget} aria-valuetext={budget ? `₹${budget}` : "No limit"}
                onChange={(e) => setBudget(Number(e.target.value))} className="mt-3 w-full accent-saffron" />
              <span className="mt-1 flex justify-between text-xs font-normal text-muted"><span>No limit</span><span>₹3000</span></span>
            </label>
            <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">You can&apos;t change these later, so choose carefully.</p>
          </>}
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <button disabled={pending} className="min-h-12 rounded-lg bg-saffron font-semibold text-on-saffron transition hover:brightness-110 disabled:opacity-60">
            {pending ? (signup ? "Creating your account…" : "Logging in…") : signup ? "Create account" : "Log in"}</button>
        </form>
      </section>
    </main>
  );
}

type Cart = { restaurant: { name: string } | null; items: { dish_id: string; name: string; qty: number; line_total: number }[];
  total: number; eta_minutes: number | null; needs_reconfirm: string[] };
type Profile = { diet: string; allergens: string[]; city: string; budget: number };
const DIET_LABEL: Record<string, string> = { veg: "Vegetarian", jain: "Jain", egg: "Eggetarian", nonveg: "Non-veg" };
const ALLERGEN_LABEL: Record<string, string> = { tree_nut: "tree nuts", peanut: "peanuts", egg: "eggs" }; // others read fine as-is

const RUNNING: Record<string, string> = {
  search_restaurants: "Searching restaurants", get_menu: "Opening a menu", view_cart: "Checking the cart",
  add_to_cart: "Updating the cart", preview_order: "Preparing the summary", place_order: "Placing the order",
  track_order: "Checking the order", cancel_order: "Cancelling the order",
};

type ToolPart = Extract<ReturnType<typeof useChat>["messages"][number]["parts"][number], { type: "dynamic-tool" }>;
type Out = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- tool results are JSON

// One plain sentence per tool step, built from its real input and result. `safe` counts dishes a search hid.
function stepLine(p: ToolPart): { text: string; blocked: boolean; safe: number } {
  const raw = p.state === "output-available" ? p.output as { content?: { text?: string }[]; isError?: boolean } : null;
  const text = raw?.content?.map((c) => c.text).join("") ?? "";
  if (p.state === "output-error" || raw?.isError) {
    const why = p.state === "output-error" ? "the tool failed" : /second/i.test(text) ? "Waited for your second yes"
      : /cart changed/i.test(text) ? "Your cart changed, so a fresh summary was needed" : text.split(/[.;](\s|$)/)[0];
    return { text: /^(Waited|Your cart)/.test(why) ? why : `Blocked: ${why}`, blocked: !/^(Waited|Your cart)/.test(why), safe: 0 };
  }
  if (!raw) return { text: `${RUNNING[p.toolName] ?? p.toolName}…`, blocked: false, safe: 0 };
  const inp = (p.input ?? {}) as Out;
  let o: Out = {};
  try { o = JSON.parse(text); } catch {}
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  switch (p.toolName) {
    case "search_restaurants": {
      const what = [inp.query && `"${inp.query}"`, inp.cuisine].filter(Boolean).join(" ") || "restaurants";
      const limits = [inp.max_price && `under ₹${inp.max_price}`, inp.max_eta_minutes && `within ${inp.max_eta_minutes} min`].filter(Boolean).join(", ");
      return { text: `Searched ${what} in ${o.city}${limits ? `, ${limits}` : ""} → ${n(o.results?.length ?? 0, "restaurant")}`,
        blocked: false, safe: o.unsafe_matches_hidden ?? 0 };
    }
    case "get_menu": {
      const dishes: Out[] = o.dishes ?? [], no = dishes.filter((d) => !d.can_order).length;
      return { text: `Opened ${o.restaurant?.name}'s menu → ${n(dishes.length, "dish", "dishes")}${no ? `, ${no} not for you` : ""}`, blocked: false, safe: 0 };
    }
    case "add_to_cart": {
      const item = (o.items as Out[] | undefined)?.find((i) => i.dish_id === inp.dish_id);
      return { text: `${item ? `Set ${item.name} to ${item.qty}` : "Removed a dish"} · cart now ₹${o.total}`, blocked: false, safe: 0 };
    }
    case "view_cart": return { text: `Checked the cart · ${n(o.items?.length ?? 0, "item")}, ₹${o.total}`, blocked: false, safe: 0 };
    case "preview_order": return { text: `Prepared the order summary · ₹${o.total}`, blocked: false, safe: 0 };
    case "place_order": return { text: `Placed order ${o.order_id} · ₹${o.total}`, blocked: false, safe: 0 };
    case "track_order": return { text: `Order ${o.order_id}: ${o.status}${o.minutes_remaining ? `, ~${o.minutes_remaining} min left` : ""}`, blocked: false, safe: 0 };
    case "cancel_order": return { text: `Cancelled order ${o.order_id}`, blocked: false, safe: 0 };
    default: return { text: p.toolName, blocked: false, safe: 0 };
  }
}

// The tool trace: one line per reply, naming the live step while Genie works and any dishes hidden for safety.
// Each step opens to its raw input and result, so the trace stays complete.
function Steps({ parts }: { parts: ReturnType<typeof useChat>["messages"][number]["parts"] }) {
  const steps = parts.flatMap((p) => p.type === "dynamic-tool" ? [p] : []);
  if (!steps.length) return null;
  const lines = steps.map(stepLine);
  const live = steps.findLast((p) => p.state === "input-streaming" || p.state === "input-available");
  const hidden = Math.max(...lines.map((l) => l.safe)); // searches overlap, so the largest count, not the sum
  return (
    <details className="mb-1 text-sm text-muted">
      <summary className="cursor-pointer">
        {live ? `${RUNNING[live.toolName] ?? "Working"}…` : `How Genie did this · ${steps.length} step${steps.length === 1 ? "" : "s"}`}
        {hidden > 0 && <span className="text-green-700 dark:text-green-400"> · Hid {hidden} dish{hidden === 1 ? "" : "es"} that don&apos;t fit your diet or allergies</span>}
      </summary>
      <ol className="mt-1 space-y-1 pl-4">
        {steps.map((p, i) => (
          <li key={p.toolCallId}>
            <span className={lines[i].blocked ? "text-amber-700 dark:text-amber-300" : ""}>{lines[i].text}</span>{" "}
            <details className="inline">
              <summary className="inline cursor-pointer text-xs underline">Show data</summary>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(p.input)}</pre>
              {p.state === "output-available" && <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">
                {(p.output as { content?: { text?: string }[] }).content?.map((c) => c.text).join("")}</pre>}
              {p.state === "output-error" && <p className="text-xs">{p.errorText}</p>}
            </details>
          </li>
        ))}
      </ol>
    </details>
  );
}

type Part = ReturnType<typeof useChat>["messages"][number]["parts"][number];
type Summary = { restaurant: string; items: Cart["items"]; total: number; eta_minutes: number; needs_reconfirm: string[] };
type Placed = { order_id: string; total: number; minutes_remaining: number | null };
const cartKey = (items: { dish_id: string; qty: number }[]) => items.map((i) => `${i.dish_id}x${i.qty}`).join();
const sentence = (r: string) => r[0].toUpperCase() + r.slice(1);

// The newest result of one tool in a reply, as text plus whether it was refused.
function lastTool(parts: Part[], name: string) {
  const p = parts.findLast((x) => x.type === "dynamic-tool" && x.toolName === name && x.state === "output-available");
  if (p?.type !== "dynamic-tool") return null;
  const out = p.output as { content?: { text?: string }[]; isError?: boolean };
  return { text: out.content?.map((c) => c.text).join("") ?? "", isError: !!out.isError };
}
const parse = <T,>(text: string): T | null => { try { return JSON.parse(text); } catch { return null; } };

type Card = { kind: "summary" | "second" | "placed"; summary: Summary | null; placed: Placed | null };

// One entry per message: the card for that reply's money moment, if it had one. The second-confirmation card
// reuses the latest summary shown before it.
function moneyCards(messages: { role: string; parts: Part[] }[]): (Card | null)[] {
  let latest: Summary | null = null;
  return messages.map((m) => {
    if (m.role !== "assistant") return null;
    const pv = lastTool(m.parts, "preview_order"), po = lastTool(m.parts, "place_order");
    if (pv && !pv.isError) latest = parse<Summary>(pv.text);
    if (po && !po.isError) return { kind: "placed", summary: latest, placed: parse<Placed>(po.text) };
    if (po && /second/i.test(po.text) && latest) return { kind: "second", summary: latest, placed: null };
    return pv && !pv.isError ? { kind: "summary", summary: latest, placed: null } : null;
  });
}

type CardActions = { yes: () => void; no: () => void } | "stale" | null;

// Money moments drawn as cards: the order summary, the second confirmation, and the placed order.
// The buttons only send the same words the user could type, so the code guard counts them the same way.
function OrderCard({ kind, summary, placed, actions }: {
  kind: "summary" | "second" | "placed"; summary: Summary | null; placed: Placed | null; actions: CardActions }) {
  const amber = kind === "second";
  return (
    <section aria-label={kind === "placed" ? "Order placed" : "Order summary"} className={`w-full max-w-sm self-start rounded-lg border p-3 text-sm ${amber
      ? "border-amber-500/60 bg-amber-50 dark:bg-amber-950/40" : "border-line"}`}>
      {kind === "placed" && placed ? <>
        <p className="font-semibold text-green-700 dark:text-green-400">Order placed</p>
        <p className="mt-1">Order {placed.order_id} · ₹{placed.total}{placed.minutes_remaining !== null && ` · arrives in ~${placed.minutes_remaining} min`}</p>
        <p className="mt-1 text-muted">Ask Genie to track or cancel it.</p>
      </> : summary && <>
        <p className={`font-semibold ${amber ? "text-amber-800 dark:text-amber-200" : ""}`}>
          {amber ? "Second confirmation needed" : `Order summary · ${summary.restaurant}`}</p>
        <ul className="mt-2 space-y-1">{summary.items.map((i) =>
          <li key={i.dish_id} className="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span>₹{i.line_total}</span></li>)}</ul>
        <p className="mt-2 flex justify-between border-t border-line pt-2 font-semibold"><span>Total</span><span>₹{summary.total}</span></p>
        <p className="text-muted">Arrives in ~{summary.eta_minutes} min</p>
        {summary.needs_reconfirm.length > 0 && <div className="mt-2 text-amber-800 dark:text-amber-200">
          <p className="font-medium">{amber ? "Please confirm once more:" : "You'll be asked to confirm twice:"}</p>
          <ul>{summary.needs_reconfirm.map((r) => <li key={r}>{sentence(r)}</li>)}</ul>
        </div>}
        {actions === "stale" && <p className="mt-2 text-muted">Your cart changed after this summary. Ask Genie for a new one.</p>}
        {actions && actions !== "stale" && <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={actions.yes} className={`min-h-11 rounded px-4 font-medium md:min-h-9 ${amber
            ? "bg-amber-500 text-black" : "bg-saffron text-on-saffron"}`}>{amber ? "Yes, place it" : "Place order"} · ₹{summary.total}</button>
          <button type="button" onClick={actions.no} className="min-h-11 rounded border border-line px-4 md:min-h-9">Change</button>
        </div>}
      </>}
    </section>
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
  const [cartOpen, setCartOpen] = useState(false); // phones only: the cart folds into a bottom bar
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
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null)).then((p) => p && setProfile(p));
  }, [token]);

  const { messages, sendMessage, regenerate, status, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat", headers: { Authorization: `Bearer ${token}` } }),
    onFinish: refreshCart,
  });
  const busy = status === "submitted" || status === "streaming";
  const itemCount = cart?.items.reduce((n, i) => n + i.qty, 0) ?? 0;
  const send = (text: string) => sendMessage({ text });
  const cards = moneyCards(messages);
  // Follow new messages, unless the user has scrolled up to reread something; sending always jumps back down.
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    const el = scroller.current;
    if (el && (follow.current || messages.at(-1)?.role === "user")) el.scrollTop = el.scrollHeight;
  }, [messages, status, error]);

  return (
    <div className="mx-auto flex h-dvh w-full max-w-5xl flex-col gap-3 p-3 md:flex-row md:gap-4 md:p-4">
      <main className="flex min-h-0 flex-1 flex-col">
        <header className="mb-3 flex items-center justify-between">
          <h1 className="font-display text-xl font-semibold tracking-tight">Twiggy <span className="text-saffron">Genie</span></h1>
          <button onClick={logout}className="text-sm underline">Log out</button>
        </header>
        {profile && <p className="mb-3 text-sm text-muted">Genie follows:{" "}
          <span className="text-foreground">{[DIET_LABEL[profile.diet] ?? profile.diet,
            ...profile.allergens.map((a) => `No ${ALLERGEN_LABEL[a] ?? a}`),
            profile.city,
            profile.budget ? `₹${profile.budget} per order` : "No budget limit",
          ].join(" · ")}</span></p>}
        <div ref={scroller} onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
          className="flex flex-1 flex-col gap-3 overflow-y-auto" aria-live="polite">
          {messages.length === 0 && <p className="text-muted">Try “veg biryani under ₹300” or “something spicy, fast”.</p>}
          {messages.map((m, idx) => {
            const card = cards[idx];
            const live = card && card.kind !== "placed" && card.summary && idx === messages.length - 1 && !busy && cart;
            const actions: CardActions = !live ? null : cartKey(cart.items) !== cartKey(card.summary!.items) ? "stale"
              : { yes: () => send(card.kind === "second" ? "Yes, I confirm again. Place it." : "Yes, place the order."),
                  no: () => send("No, I want to change something.") };
            return <Fragment key={m.id}>
              <div className={`max-w-[85%] rounded-lg px-3 py-2 ${m.role === "user"
                ? "self-end bg-saffron/15" : "self-start bg-surface"}`}>
                <Steps parts={m.parts} />
                {m.parts.map((p, i) => p.type === "text" && <p key={i} className="whitespace-pre-wrap">{p.text}</p>)}
              </div>
              {card && <OrderCard kind={card.kind} summary={card.summary} placed={card.placed} actions={actions} />}
            </Fragment>;
          })}
          {status === "submitted" && <p className="text-sm text-muted">Genie is thinking…</p>}
          {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-600 dark:text-red-400">
            <span>Genie couldn&apos;t answer. Google&apos;s AI may be busy.</span>
            <button type="button" onClick={() => regenerate()}
              className="min-h-11 rounded border border-current px-3 md:min-h-8">Try again</button>
          </div>}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || busy) return;
          send(input);
          setInput("");
        }}>
          <label htmlFor="msg" className="sr-only">Message</label>
          <input id="msg" value={input} onChange={(e) => setInput(e.target.value)} placeholder="What are you hungry for?"
            className="flex-1 rounded border border-line bg-transparent px-3 py-2" />
          <button disabled={busy} className="rounded bg-saffron px-4 font-medium text-on-saffron disabled:opacity-50">Send</button>
        </form>
      </main>

      <aside className="rounded-lg border border-line p-3 md:w-64 md:shrink-0" aria-label="Cart">
        <button type="button" onClick={() => setCartOpen(!cartOpen)} aria-expanded={cartOpen} aria-controls="cart-body"
          className="flex min-h-11 w-full items-center justify-between font-semibold md:hidden">
          <span>Cart · {itemCount ? `${itemCount} item${itemCount > 1 ? "s" : ""} · ₹${cart!.total}` : "empty"}</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" className={`h-5 w-5 transition-transform ${cartOpen ? "" : "rotate-180"}`}>
            <path d="M5 12.5 10 7.5l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <div id="cart-body" className={`${cartOpen ? "mt-2 max-h-[45dvh] overflow-y-auto" : "hidden"} md:mt-0 md:block md:max-h-none`}>
        <h2 className="mb-2 hidden font-semibold md:block">Cart</h2>
        {!cart?.items.length ? <p className="text-sm text-muted">Empty</p> : <>
          <p className="mb-2 text-sm text-muted">{cart.restaurant?.name}</p>
          <ul className="space-y-1 text-sm">{cart.items.map((i) =>
            <li key={i.dish_id} className="flex items-center gap-2">
              <span className="flex-1">{i.name}</span>
              <button type="button" aria-label={`One less ${i.name}`} disabled={cartBusy}
                onClick={() => setQty(i.dish_id, i.qty - 1)} className="h-11 w-11 rounded border border-line disabled:opacity-50 md:h-8 md:w-8">−</button>
              <span className="w-5 text-center">{i.qty}</span>
              <button type="button" aria-label={`One more ${i.name}`} disabled={cartBusy || i.qty >= 50}
                onClick={() => setQty(i.dish_id, i.qty + 1)} className="h-11 w-11 rounded border border-line disabled:opacity-50 md:h-8 md:w-8">+</button>
              <span className="w-14 text-right">₹{i.line_total}</span>
            </li>)}</ul>
          <p className="mt-2 flex justify-between border-t border-line pt-2 font-semibold">
            <span>Total</span><span>₹{cart.total}</span></p>
          {cart.eta_minutes !== null && <p className="text-sm text-muted">~{cart.eta_minutes} min</p>}
          {cart.needs_reconfirm.length > 0 && <div className="mt-2 rounded border border-amber-500/50 bg-amber-50 p-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-medium">Genie will ask you to confirm twice:</p>
            <ul>{cart.needs_reconfirm.map((r) => <li key={r}>{r[0].toUpperCase() + r.slice(1)}</li>)}</ul>
          </div>}
          {cartError && <p role="alert" className="text-sm text-red-600">{cartError}</p>}
        </>}
        </div>
      </aside>
    </div>
  );
}
