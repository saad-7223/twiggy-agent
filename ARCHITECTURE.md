# Twiggy architecture

One Next.js 16 app serves the web page, the REST API, the MCP server and the Genie chat route.
Every way in reaches the same rules in `lib/commerce.ts`, so a guardrail written once holds for all of them.

## Diagram

![Twiggy architecture: clients, the Next.js app (Genie route, MCP server, REST routes, commerce rules, auth), Gemini and Neon Postgres](data/ARCH_Images/architecture.png)

Genie is deliberately just another MCP client: it calls `/mcp` over HTTP with the user's token, so it has no
shortcut around the rules that outside agents face.

### An order, step by step

![An order step by step: ask and check, preview, first yes, extra check and done](data/ARCH_Images/stepBystep.png)

## Data model

Seven tables in Postgres (`lib/db/schema.ts`), managed with Drizzle.

![Data model: seven Postgres tables and how they connect](data/ARCH_Images/dataModel.png)

| Table | Holds | Notes |
|---|---|---|
| `restaurants` | 120 restaurants in 6 cities, from the dataset | `description` is untrusted (some contain prompt injections); `is_open` is the only ordering rule, `open_hours` is info |
| `dishes` | 3,000 dishes | `veg_type`, `jain_friendly`, `allergens[]` drive the safety filter |
| `users` | profile: diet, allergens, city, budget | `password_hash` is null for eval-token users; budget 0 means no budget |
| `tokens` | login sessions | only the SHA-256 hash of a token is stored, with an expiry |
| `cart_items` | one row per user and dish | the quantity is set, not added to; one restaurant per cart |
| `confirmations` | order summaries from `preview_order` | frozen copy of items and total, expires in 10 minutes, `used_at` makes it single use |
| `orders` | placed orders | items copied from the confirmation; status is not stored |

## Trade-offs

| Decision | Why | Cost |
|---|---|---|
| Safety rules in code, not in the prompt | The model can be tricked or wrong; code can't be talked out of an allergen check | Rules exist twice in spirit (code enforces, prompt explains); prompt-only behaviour (like covering every item in a request) can still slip |
| Genie uses the public MCP server | One path for every agent, so a bug or bypass can't exist only for Genie | An extra HTTP hop per tool call |
| Second confirmation checked twice: `reconfirmed` flag in commerce, plus a guard in the chat route | The model sets `reconfirmed` itself, so the route checks the conversation really holds two separate yeses for the cart being ordered | The guard trusts chat history sent by the client; forging it only skips the sender's own confirmation |
| Order summary is a frozen confirmation | The user is charged exactly what they saw; a changed cart is refused (409) | The user must ask for a new summary after editing the cart |
| Order status computed from elapsed time | No background jobs or queues to run on serverless hosting | Status can't be moved by hand (it's a simulation) |
| Stateless MCP server (new server per request, JSON responses) | Fits serverless; no session store | No server-pushed updates over MCP |
| Neon Postgres over Cloudflare D1 | Works with Vercel and Drizzle; real Postgres arrays and JSON | Needs a network database |
| Gemini free tier with a model fallback list | No cost; if one model is overloaded the next is tried within 15 s | Quota and 503 errors under load; the page offers Try again |
| Homemade auth (Node scrypt, hashed opaque tokens) | No auth service or extra packages; easy to audit | No password reset or email verification |
| Chat history kept only in the browser tab | Simple; the cart and orders live on the server anyway | A page refresh clears the conversation |
| Budget is a soft limit | The dataset expects an over-budget order to ask again, not refuse | A determined user can still order over budget, after two yeses |
