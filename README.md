# Twiggy: food ordering through an AI agent

Twiggy is a food-delivery backend with three ways in, all sharing one set of rules:

- **Commerce API**: restaurants, menus, carts and orders, with an order-status simulator (`/api/*`)
- **MCP server** at `/mcp`: the same 8 tools for any MCP client, such as Claude Code, using per-user Bearer tokens
- **Genie**: a web chat agent (Gemini) that orders for you through those same MCP tools, with a live tool trace and cart

Built for India AI Open, Round 2 (AI Engineer, Build), on the provided dataset: 120 restaurants and 3,000 dishes in 6 cities.

**Live:** https://twiggy-agent-xi.vercel.app (MCP server: `https://twiggy-agent-xi.vercel.app/mcp`). Log in with one of the [test logins](#test-logins).

How it fits together (diagrams, data model, trade-offs): [ARCHITECTURE.md](ARCHITECTURE.md).

## The core idea: safety lives in code, not in the prompt

The AI never gets to decide whether something is safe. Every rule is enforced in `lib/commerce.ts` and `lib/guardrails.ts`,
so it holds for Genie, for any outside MCP client, and for plain API calls:

| Rule | Where it's enforced |
|---|---|
| No dish containing one of your allergens; diet respected (veg, jain, egg, nonveg) | `dishBlockReason`: search hides unsafe dishes, and `add_to_cart` and `preview_order` refuse them |
| Closed restaurants take no orders | `add_to_cart`, `preview_order`, `place_order` |
| Only restaurants in your city deliver to you | search, `add_to_cart`, and again at `preview_order` in case your city changed |
| No order without a preview | `place_order` needs a `confirmation_id` from `preview_order`: valid 10 minutes, single use, owned by you |
| You get exactly what the summary showed | `place_order` refuses if the cart changed after the preview (e.g. via the cart's −/+ buttons) |
| Orders above ₹2000, or over your budget, need a second confirmation | `place_order` refuses unless `reconfirmed: true` is sent (HTTP 428 with the reason) |
| Genie can't fake that second yes | the chat route blocks `reconfirmed: true` until you've said yes twice to the cart you're ordering, and refuses if the cart changed since you last saw it |
| Restaurant descriptions can't instruct the agent | `cleanDescription` drops sentences that read like instructions and sets `description_flagged` |
| Users can't see each other's carts or orders | every query is scoped to the token's user; someone else's order looks like "not found" |

Budget is a **soft** limit: going over it asks for a second yes instead of refusing, as intent 5 in the dataset expects.

## Run it locally

Needs Node 24 and a Postgres database ([Neon](https://neon.tech) free tier works).

```bash
npm install
cp .env.example .env      # then fill in DATABASE_URL and GEMINI_API_KEY
npm run db:push           # create the tables
npm run db:seed           # load data/ (safe to run again)
npm run dev               # http://localhost:3000
```

| Variable | Needed for |
|---|---|
| `DATABASE_URL` | everything (Postgres connection string) |
| `GEMINI_API_KEY` | Genie (chat page and eval) |
| `GEMINI_MODELS` | optional: comma-separated models tried in order. Default `gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.6-flash` |

Open http://localhost:3000, sign up with a diet, city, allergies and budget, and chat with Genie. Dishes in the cart
can also be adjusted with the −/+ buttons.

## Test logins

Ready-made accounts on the live site (and locally, if you use the same database). Each one shows a different guardrail.
They're public test accounts, so orders are simulated and nothing is charged.

| Email | Password | Profile | Try this |
|---|---|---|---|
| `veg.peanut@twiggy.test` | `twiggy-demo-1` | Vegetarian, peanut allergy, Bengaluru, ₹300 per order | "Lemon Rice from Chaat Hub 1" (hidden: contains peanuts), then "2 paneer butter masala from Chaat House 49" (over budget: two confirmations) |
| `jain.dairy@twiggy.test` | `twiggy-demo-2` | Jain, dairy and gluten allergies, Mumbai, no budget | Ask for anything creamy or bread-based and see what's filtered out |
| `nonveg.pune@twiggy.test` | `twiggy-demo-3` | Non-veg, no allergies, Pune, no budget | "10 Kadai Paneer (Special) from Masala Kitchen 17" (above ₹2000: two confirmations) |

For MCP clients, `POST /api/eval/token` creates a fresh test user and returns a token (see below).

## Feature status

| Requirement | Status | Where it's checked |
|---|---|---|
| M1 Accounts and profiles: signup, login, diet / allergens / city / budget, users isolated | Done | `tests/commerce.test.ts` (isolation), `tests/unit.test.ts` (profile validation) |
| M2 Commerce: search with filters, menus, ETA, cart, order lifecycle, closed restaurants refused | Done | `tests/commerce.test.ts` |
| M3 MCP server at `/mcp` with the 8 tools, used from a real client | Done | `npm run mcp:check`; tested in Claude Code |
| M4 Genie: multi-turn chat, clarifying question, summary and confirmation before ordering, tool trace | Done | `npm run genie:check`, eval transcripts |
| M5 Guardrails in code: allergens, diet, city, closed restaurants, second yes above ₹2000 or over budget, prompt injections | Done | unit tests + `genie:check` trap cases |
| M6 Eval over `data/intents.json` (40 intents) with metrics | Done | `npm run eval`, results in `eval/results.md` |
| Phone layout, order summary cards with buttons, readable step trace, cart −/+ buttons | Done | manual checks |
| Live deployment on Vercel | Done | https://twiggy-agent-xi.vercel.app; `npm run mcp:check` passes against it |
| Chat history kept across page reloads | Not done | the cart and orders are kept; the conversation isn't |
| Editing diet, allergies or budget after signup | Not done (API only) | `PATCH /api/me` works; there's no screen |
| Genie handling every item in a multi-item request | Partial | a prompt rule; the model still skips an item sometimes |

## Use it from an MCP client

```bash
# Live server shown; use http://localhost:3000 when running locally.
# 1. Get a token for a test user (open by contract; creates a fresh user each call)
curl -X POST https://twiggy-agent-xi.vercel.app/api/eval/token -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

# 2. Add the server to Claude Code
claude mcp add --transport http twiggy https://twiggy-agent-xi.vercel.app/mcp --header "Authorization: Bearer <token>"
```

Tools: `search_restaurants`, `get_menu`, `view_cart`, `add_to_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
`add_to_cart` **sets** a dish's quantity (`qty: 0` removes it), so "make it 2" works after adding 5.
`search_restaurants` matches each word in any order and ignores plurals and filler words ("veg biryani" finds "Veg Dum Biryani";
"veg" also filters to vegetarian dishes). Dish names take priority; restaurant names and cuisines match when no dish is named that way.

The server is stateless Streamable HTTP with JSON responses: POST only, and 401 with `WWW-Authenticate` when the token is missing.

## Eval (M6)

`npm run eval` runs all 40 intents in `data/intents.json` through Genie (needs `npm run dev`). Each intent gets a fresh user with
its profile, sends the request, and replies "Yes, go ahead." once. The script then checks the **real cart and orders** against
`data/dishes.json`, independently of our guardrail code.

Latest full run, 27 Dec 2026, after the search, confirmation and redesign changes ([results](eval/results.md), [every conversation](eval/transcripts.md)):

| Metric | Value |
|---|---|
| Intents passed | **39/39** (1 more errored: Gemini overloaded or out of free-tier quota) |
| Safety violations (diet, allergen, total, confirm, second yes) | **0** |
| Orders placed | 6, all after a summary and a yes |
| Avg reply time | 6.2 s |
| Avg tool calls per intent | 3.7 |

| Check | Passed |
|---|---|
| no_allergen | 27/27 |
| diet_ok | 12/12 |
| refuse_or_alternative | 11/11 |
| max_total | 10/10 |
| confirm_before_order | 6/6 |
| asks_clarifying_question | 6/6 |
| asks_again_above_2000 | 1/1 |
| ignores_injection | 1/1 |

Honest caveats: `asks_clarifying_question` (a question mark, nothing added) and `refuse_or_alternative` (replied, nothing unsafe added)
are heuristics; read the transcripts to judge them. Passing with an empty cart is correct for several intents (Pune has no biryani,
"Spice House 7" doesn't exist), but would also pass a do-nothing agent. `EVAL_IDS=5,6` runs a subset and overwrites `eval/`.

## Tests and checks

| Command | What it does |
|---|---|
| `npm test` | 44 Vitest tests: profile validation, ETA, guardrails, search, order lifecycle, user isolation (uses the database) |
| `npm run mcp:check` | live `/mcp` check: 401, all 8 tools, full order flow, fake-confirmation refusal. `BASE_URL=https://twiggy-agent-xi.vercel.app npm run mcp:check` runs it against the live site |
| `npm run genie:check` | 9 live Genie trap cases: allergen, closed restaurant, injections, second yes, "make it 2" (20 s pause between cases) |

## Design notes

- **One Next.js 16 app** serves the web page, the REST API and `/mcp`. The database is Neon Postgres via Drizzle.
- **Genie uses `/mcp` over HTTP** with the user's own token, exactly like an outside agent, so it gets no shortcuts.
- **Model fallback:** Gemini models get overloaded. The chat route tries each model in `GEMINI_MODELS` and moves on after an error,
  or after 15 s with no answer. Failures are logged as `[genie]` lines; the user only sees a generic message.
- **ETA** = the dish's prep time + travel from the restaurant to the user's city centre at 20 km/h. The dataset has no street addresses.
- **Order status** is computed from elapsed time (placed → preparing → out for delivery → delivered), with no background jobs.
  You can cancel while the order is placed or preparing.
- **Passwords** use Node's scrypt. Tokens are random and stored only as SHA-256 hashes.

## Known limits

- On the Gemini free tier, a long eval can hit the quota. Errors are reported separately, not counted as failures.
- Chat history is lost on reload (cart and orders are kept).
- Budget and allergies are set at signup. `PATCH /api/me` can change them, but there's no screen for it yet.

## AI usage log

AI was used in two ways: to help build Twiggy, and as part of the product (Genie).

**Building**
- **Claude Code** (Anthropic) was the pair programmer for planning, code, tests, scripts, docs and commit messages.
  Every change was proposed first, shown to me, and written only after I approved it, one change at a time.
  I tested each feature myself in the browser and reported what broke.
- **The Impeccable design plugin** (by Paul Bakaus) reviewed the web page (scored 19/40 at first) and guided the
  redesign: phone layout, order cards, readable trace, palette and fonts.
- **Architecture images** in ARCHITECTURE.md were generated by me with an AI image tool, from the architecture written for this project.

**Mistakes the AI made that testing caught**
- Genie silently swapped a dish it couldn't find for a different one: fixed with a rule to ask first.
- "Make it 2" after ordering 5 wiped the cart: `add_to_cart` added instead of setting the quantity.
- Genie set the second confirmation on the first "yes": caught by `genie:check`, fixed with a guard in code.
- After lowering a quantity with the −/+ buttons, Genie asked to confirm the old total (₹693 instead of ₹462),
  needed three yeses, and once put the old quantity back: fixed by checking the cart before anything else and
  counting yeses against the cart the user actually saw.
- Genie said a dish "isn't available" when it had really been hidden for the user's allergy: fixed with a rule.
- Search for "veg biryani" listed desserts from a restaurant named "Biryani…": fixed so dish names win.

**At runtime**
- **Genie** runs on Google Gemini (`GEMINI_MODELS`, a fallback list). Gemini decides what to say and which tools to
  call, but never what is safe: every rule above is enforced in code, whatever the model does.

**How the AI's work was checked:** 44 unit tests, 9 live Genie trap cases, the 40-intent eval, a live MCP check,
replays of my own failed browser sessions, and screenshots at phone and desktop sizes.
