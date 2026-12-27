# Architecture

## Request path

React → FastAPI /api/chat → Gemini structured plan or local parser → MCP ClientSession → /mcp → commerce functions → SQLite or PostgreSQL and JSON catalogue.

External MCP clients use the same Streamable HTTP endpoint. Genie uses HTTPX's in-process ASGI transport to avoid a loopback socket. Both paths run protocol initialization, bearer authentication, typed tool validation and structured results. The REST routes call the same commerce functions. NDJSON events carry tool names and arguments, word-sized response chunks, order snapshots and a final outcome. SSE pushes status changes. Chat prose is rendered from tool results. Gemini does not generate the final stream.

## Identity and state

The browser gets a guest identity for browsing. Shared commerce functions reject guests before issuing or consuming confirmation IDs, including over MCP. Registered users are identified by the user ID resolved from their bearer session. Phone numbers, emails and addresses are never order lookup keys. Signup or login can transfer compatible cart lines, never orders or preview IDs. Test identities are explicitly recorded in eval_users. Disable the challenge endpoint with TWIGGY_ENABLE_EVAL=0 in regular deployments.

The gateway hashes each bearer token and resolves a 24-hour session. A context variable scopes all tools to that user. Signup stores salted scrypt hashes. The database contains users with profile, cart quantities and chat state, sessions, one active preview per user and immutable order snapshots with a cancellation flag. Each write takes a transaction before reading mutable state. Chat turns use an additional per-user async lock. The browser caches up to 40 exchanges in session storage. Server-side state holds shortlisted dish IDs, pending follow-up information and constraints. Common edits use this state directly. Transient model failures can retry the read-only plan step once. If Google is unreachable, the local parser handles supported requests without exposing provider diagnostics. Use one worker with persistent storage for SQLite. Vercel uses PostgreSQL row locks to serialize transactions per user across instances. Each chat lock is process-local, so overlapping turns sent to different instances may interleave. Confirmation validation and order creation share one database transaction. The browser keeps the bearer in session storage. Use TLS and protect the database, which contains delivery details and pending chat IDs.

## Matching

The loader retains dataset IDs and discards descriptions before constructing any tool data. Search intersects profile safety, city, open flag, restaurant rating, cuisine, requested diet, excluded allergens, spice, price and ETA. Matching dishes are ranked by budget fit and rating, breaking ties by ETA and price. Travel is the ceiling of great-circle kilometres times 2.5 minutes. The cart ETA is the maximum of its individual prep-plus-travel times. This assumes parallel preparation and delivery. Prices are rupees with no fees. Availability requires both the supplied is_open flag and a current time inside the IST opening interval. Closing time is exclusive. An overnight interval continues past midnight. Cart lines remain removable after closure. Each preview and confirmation validates one restaurant and placement removes only its lines.

Veg excludes egg and meat. Jain additionally requires the Jain flag. Eggetarian allows egg and veg. Nonveg allows all three. Unknown profile allergens are rejected. Every mutation, preview and placement rechecks catalogue values. Changing diet, allergens or city clears the cart. Address and budget edits retain cart contents and invalidate consent. The requested total is a hard limit for Genie additions. A profile default is a threshold for extra consent.

## Ask versus act

The planner can find, change quantity, swap, repeat or clarify. A vague request or an edit with no unique target produces one question. A request without a match leaves the cart unchanged. After a change, guests are prompted to sign in. Signed-in diners choose the order type and receive a full preview. The rule fallback recognizes common dataset phrases and a small Hinglish vocabulary. It cannot reliably interpret arbitrary requests, unsupported allergies or complex combinations. The model also can misunderstand free text. Set dietary restrictions on the profile for enforcement across clients.

## Consent and lifecycle

The selected address is the source of the delivery city. Search, menus, cart mutations, previews and placement check the restaurant city. Both addresses are stored on the user profile. Only the selected destination enters the order snapshot. Dine-in and takeaway use the single restaurant name and city, with preparation time only. Their final two stages are READY then SERVED or COLLECTED.

Genie asks for fulfillment before presenting the binding preview. The option and destination are part of the immutable snapshot. Changing the option generates a new preview. The model cannot invoke checkout. Chat accepts a narrow affirmative only with the receipt emitted at the end of the displayed preview. The receipt is a digest of that specific ID. A fresh chat cannot confirm a hidden preview. MCP accepts a random ID bound to a user, snapshot, expiry and consent stage. An atomic transaction validates it, rotates it for high totals or consumes it while creating the order and clearing the cart. This protects against stale edits, replay and concurrent submissions even if a model ignores instructions.

Status is computed from elapsed time on each read. The five stages advance every 15 seconds through PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Cancellation is available during the first two stages. This simulator survives restarts without a background queue. The browser subscribes to the latest order and polls the live cart every five seconds while visible.


## Prompt injection boundaries

Genie checks normalized text for common instruction overrides, credential requests and invisible control characters before invoking Gemini or any commerce tool. This screening is heuristic. It can miss novel phrasing and reject some legitimate input. It is only one layer, consistent with [OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).

The catalogue importer selects known fields, validates labels and drops free-form notes and descriptions. Gemini receives a JSON message, quantities, prices, spice levels, diet labels and prior constraints. Delivery details, catalogue names and tool results stay outside the planner input unless typed in the message. No model tool exists for reading files, environment variables or URLs. Model responses are parsed as strict typed plans. Extra fields are rejected. Cart edits require independent evidence of the action and quantity in the user's message. Unknown or conflicting selections trigger clarification. Tool exceptions are mapped to fixed messages. Payment and consent decisions remain outside Gemini.

The tests cover simulated model misuse, malicious descriptions, direct overrides, credential requests, obfuscation and forged consent. The local parser can still misunderstand a meal request. These tests do not establish immunity to prompt injection or control how an external MCP client interprets its own inputs.
