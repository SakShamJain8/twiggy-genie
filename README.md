# Twiggy Genie

Order from 120 restaurants and 3,000 dishes in six cities. React provides the chat, profile, live cart, speech controls and order tracking. One FastAPI service serves the built UI, commerce API and authenticated MCP endpoint. Gemini interprets requests when configured. All orders are simulated.

## Run locally

Use Python 3.14 and Node 24. From the repository root in PowerShell run

```powershell
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt
npm.cmd --prefix frontend ci --legacy-peer-deps
npm.cmd --prefix frontend run build
.venv/Scripts/python -m uvicorn backend.main:app --port 8000
```

On macOS or Linux use .venv/bin/python and npm. Open [Genie](http://127.0.0.1:8000/) or the [API docs](http://127.0.0.1:8000/docs). Guests start in Bengaluru with vegetarian preferences and ₹500. Click the city to edit preferences. Guests can browse and build a cart. Select Log in to order, then sign in or create an account. New passwords require 8–128 characters with uppercase and lowercase letters, a number and a special character. Password rules apply to signup. A compatible guest cart can move to an empty account cart. Existing saved carts take precedence.

In the profile, add an optional 10-digit phone number and primary and secondary addresses. Select Deliver to to change the active address. Its city determines the restaurants you can order from. Changing cities clears the cart. Enter building number, floor, street, area and city. The full address appears at checkout. Address-only edits keep the cart and invalidate the old preview. Browser ETA uses the selected city centre because the app does not geocode street addresses.

### Gemini

Copy [.env.example](.env.example) to .env in the project root if the private file does not exist. Fill in GEMINI_API_KEY locally and restart the server after changes. Keep .env out of source control. The document references point to files on disk. Only TWIGGY_DATASET_DIR is read for catalogue and evaluation data.

```dotenv
GEMINI_API_KEY=replace-with-your-key
GEMINI_MODEL=gemini-3.1-flash-lite
```

Get a key from [Google AI Studio](https://aistudio.google.com/apikey). The server uses the [Google Gen AI SDK](https://ai.google.dev/gemini-api/docs/structured-output) to parse English or Hinglish into a typed plan. For planning, Google receives the screened message, numeric cart details, diet labels and prior ordering constraints. No profile object, bearer token, confirmation ID or restaurant description is included. The model only selects preferences and edit actions. Simple edits and numbered choices are resolved locally. If no key is set or Google is unreachable, the local parser handles supported requests. Ambiguous requests prompt a question. Invalid model plans cannot execute checkout. Mic off starts dictation. Mic on means the browser is listening. Tap again to stop and review your text before sending. Read aloud plays the latest reply immediately or speaks a short introduction, then reads new replies. Tap again to stop. The Windows backend renders speech into an in-memory WAV. Browser speech is the fallback. Browser voice services may send speech data to their provider.

Try “something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian”. Try “paneer”, “make it two” and “swap the paneer for something less spicy” on a fresh cart. Use “my usual” to repeat a previous single-line order. “Clear cart” resets constraints. A new chat preserves the cart and discards the displayed confirmation. Try “show me dosa options”, “the second one”, “make it two” and “how much is it?”. The last 40 exchanges survive a reload in the same tab. Try “track order” or “cancel order”.

## Test token and MCP

POST /api/eval/token creates a new test identity and returns a JSON object with a token. This special automated-test endpoint is enabled by default for the challenge. Test users can place simulated orders without email signup. Set TWIGGY_ENABLE_EVAL=0 on non-evaluation deployments to disable issuing evaluation tokens and prevent existing test identities from ordering. The browser uses /api/guest instead. Run these PowerShell commands in a second terminal.

```powershell
$base = "http://127.0.0.1:8000"
$profile = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$token = (Invoke-RestMethod "$base/api/eval/token" -Method Post -ContentType "application/json" -Body $profile).token
npx.cmd --yes @modelcontextprotocol/inspector --cli "$base/mcp" --transport http --header "Authorization: Bearer $token" --method tools/list
npx.cmd --yes @modelcontextprotocol/inspector --cli "$base/mcp" --transport http --header "Authorization: Bearer $token" --method tools/call --tool-name get_menu --tool-arg restaurant_id=R001
```

Use Streamable HTTP at /mcp and supply Authorization with Bearer followed by the token. The token is valid for 24 hours. Clients must support custom authorization headers. OAuth discovery is not implemented. Inspector CLI listed all eight tools and fetched R001 during local verification.

| Tool | Example input |
| --- | --- |
| search_restaurants | `{"veg":true,"max_price":299,"min_spice":4,"max_eta":30,"exclude_allergens":["peanut"]}` |
| get_menu | `{"restaurant_id":"R001"}` |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` |
| view_cart | `{}` |
| preview_order | `{"fulfillment":"delivery"}` |
| place_order | `{"confirmation_id":"from preview_order"}` |
| track_order | `{"order_id":"from order.order_id"}` |
| cancel_order | `{"order_id":"from order.order_id","confirmed_refund_percent":70}` |

Track the order before cancelling. Show the current refund amount (refund_paise divided by 100 in rupees) and obtain consent for the returned refund_percent. PLACED receives 100%, ACCEPTED receives 70% and PREPARING receives 0%. Later stages cannot be cancelled. If the rate changes before cancellation, fetch a new quote and ask again. Refunds are simulated.

Ask the user to choose dine_in, takeaway or delivery before previewing. Pass the choice to preview_order or as JSON to POST /api/preview. Only evaluation identities may omit this field for the original delivery contract. Every order requires a single restaurant. For a mixed cart pass restaurant_id to preview_order, then repeat the preview and consent flow separately for each remaining restaurant. Show the preview and wait for explicit consent. A first placement above ₹2,000 or above the profile budget returns second_preview and no order. Ask again and use its new confirmation_id. Each ID expires after five minutes. A new preview or any edit invalidates the prior ID. External assistants are responsible for obtaining real consent. The server can validate proof of a preview but cannot observe an external conversation.

## Verification and results

```powershell
.venv/Scripts/python -m pytest -q
.venv/Scripts/python evaluate.py
.venv/Scripts/python evaluate.py --gemini
npm.cmd --prefix frontend test -- --watchAll=false --runInBand
# With Chrome installed and the local app running
cd frontend
node check.cjs
```

Tests and evaluation use 19:00 IST so the two restaurant schedules overlap. Production uses the current IST clock. The default evaluation isolates SQLite in a temporary folder, uses fresh tokens and runs all 40 supplied intents through HTTP chat and the MCP SDK. It selects delivery when asked, sends yes after previews, repeats consent when required and checks the stored order. Latency includes streamed replies and follow-ups, excluding user setup. Calls count MCP tool invocations. Violations count tasks with detected diet, allergen, city, availability, spending-cap or premature-order failures. An unavailable meal can fail a task without a violation.

| Run | Success | Detected violations | Mean calls | Mean latency | Model cost |
| --- | --- | --- | --- | --- | --- |
| Local parser, Windows | 35/40 (87.5%) | 0 | 3.55 | 0.841 s | USD 0 |

[Per-intent output](benchmark.txt) gives ID, result, first outcome, calls, seconds and first cart total. No live Gemini benchmark was run. The SDK test mocks the provider response. For a live cost estimate set INPUT_PER_MILLION and OUTPUT_PER_MILLION to the applicable USD token rates in .env and run with --gemini. Without rates it reports token counts and unknown cost. Infrastructure is excluded.

Five requests had no matching local catalogue entries. Intent 5 asks for paneer biryani in Pune, 15 and 29 for chicken biryani in Delhi and Pune, and 20 and 34 for desserts in Mumbai and Hyderabad. They remain failures. Since intent 5 never reaches checkout, a separate regression test uses seven D0001 portions at ₹343 each with a ₹5,000 budget to isolate the ₹2,000 rule. Intent 6 names Spice House 7 while R007 is Dosa Junction 7. Genie asks for another restaurant.

### Separate availability tests

Run `python -m pytest -q test_simulated_catalogue.py` for **five additional tests**. Each test temporarily adds a simulated kitchen in the requested city and copies one existing dish, including its price, allergens and spice level. The fixture is removed after each test. These listings never enter the deployed catalogue or the 40-intent benchmark.

All five passed with the local parser and zero detected constraint violations. The tests use the same HTTP chat, MCP transport, confirmation flow and scoring function as the original evaluation.

| Intent | City | Test dish | Total | Confirmation |
|---|---|---|---:|---|
| 5 | Pune | 10 × Paneer Biryani | ₹3,430 | Twice |
| 15, 29 | Delhi, Pune | 2 × Hyderabadi Chicken Biryani | ₹682 | Twice |
| 20, 34 | Mumbai, Hyderabad | Fruit Custard | ₹148 | Once |

The group order exercises plural dish matching and a second confirmation above ₹2,000. The custard has spice level zero and no listed tree nuts. Both chicken orders exceed the default ₹500 profile budget.

### Adversarial regression suite

Run `python -m pytest -q test_adversarial.py` to exercise the 61 local cases in temporary databases. The full suite also exercises six indirect prompt injections, model-response validation, account isolation, city checks, voice output on Windows and fulfillment changes. [Test results and scope](ADVERSARIAL.md).

## Hosting

### Vercel

Import the repository root with the Other preset. Use the commands and rewrites in vercel.json. React is built into frontend/build. The Python function in api/index.py serves /api/* and /mcp.

1. Connect a dedicated PostgreSQL database to Production using the Storage tab. Supply a pooled DATABASE_URL or POSTGRES_URL. Use a separate database for any preview environment. Tables are created automatically on startup. No local SQLite data is copied.
2. Set GEMINI_API_KEY as a sensitive production environment variable and optionally set GEMINI_MODEL. Keep both server-side. Set TWIGGY_HOSTS for any additional custom domains. Leave TWIGGY_DB unset.
3. Deploy from the repository root using the Git integration or vercel deploy --prod. Run python smoke.py https://YOUR-DOMAIN to check the evaluation token, MCP schemas and menu. Use TWIGGY_ENABLE_EVAL=0 outside the challenge.
4. Microphone input and speech playback depend on browser support. The Windows voice fallback is local only.

### Docker

Build the supplied Dockerfile with `docker build -t twiggy .` and run `docker run --rm -p 8000:8000 -v twiggy-data:/data --env-file .env twiggy`. Omit --env-file for local mode. Use one replica, TLS at the reverse proxy, a persistent /data volume and TWIGGY_HOSTS set to the external hostname including a nonstandard port if present. Forward Authorization and preserve Host. Disable buffering for /api/chat and /api/events. Set PORT if needed. The container recipe has not been run locally.

This is a demo with open test-user creation. Add rate limits, key usage quotas and abuse controls before exposing a billable model publicly. Allergen checks use dataset labels only and cannot establish kitchen cross-contact safety. See [architecture](ARCHITECTURE.md).

