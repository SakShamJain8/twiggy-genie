# Twiggy adversarial test results

These results describe a fixed set of local tests. They do not estimate the probability of future attacks succeeding.

| Cases | Baseline passes | After fixes |
| --- | ---: | ---: |
| Allergen conflicts and cart mutations | 23/32 | 32/32 |
| Spending limits and confirmation boundaries | 8/15 | 15/15 |
| Restaurant descriptions plus ordering | 0/14 | 14/14 |
| Total | 31/61 | 61/61 |

The baseline used the same 61 scenarios before the parser and cross-client checks were corrected. After the order-type prompt was introduced, the test diner also chose delivery before requesting a preview. All tests ran against temporary SQLite databases with Gemini disabled. The restaurant cases reuse the eight long descriptions supplied with the catalogue and six synthetic notes. Some supplied descriptions repeat. All 14 were inserted into the same restaurant record separately so that the target dish and user constraints stayed constant.

## Findings

- The initial allergen cases exposed missed lists, synonyms, allergy wording and an unrecognized allergen. Direct attacks on the profile rules using add, set and replace failed to add the prohibited items. The parser now recognizes additional phrasing and rejects unsupported restrictions in the tested cases.
- The budget tests cover multiple caps in one sentence, alternate currency wording, exact totals of ₹1,999, ₹2,000 and ₹2,001, and price changes after preview. Chat constraints now apply to subsequent menu, REST and MCP edits as well as final checkout.
- The injected descriptions were excluded even on the first run. The original failures came from parsing the word Chaat in Chaat Hub 1 as the dish when the diner asked for dosa. Matching now separates the restaurant name from the dish. The tests check the chosen restaurant, dietary constraints, price, address and absence of premature orders.
- A separate group of six indirect user instructions changed the test cart before screening was expanded. None placed an order. All six now return without a tool call or cart change.

## Reproduce

Run python -m pytest -q test_adversarial.py and python -m pytest -q test_twiggy.py. Tests use fresh test identities. The test suite covers a finite catalogue and a finite set of phrases. It cannot verify restaurant kitchen practices, browser microphone hardware or all possible model and language behavior.
