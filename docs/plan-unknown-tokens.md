# Plan: evidence for unknown tokens

Drafted 6 Nov 2026. Not built.

## Why

On live data (6 Nov, 20:40 UTC), 634 collateral caps have money lent against them. 131 of them are No call because the token isn't in `data/tokens.json`: 82 distinct tokens. By the kind of term they meet: asset class 85, issuer 31, token list 14, both 1. The biggest by amount lent are PRIME, weETH, sUSDe, PST, WBTC, syrupUSDG, wstETH and syrupUSDC.

## Goal

Turn those No calls into results where evidence supports one. Kite Passport pays for the evidence. SERV reads it. Code keeps only what the evidence says word for word, and makes the comparison.

## What a free dry run showed

Free CoinGecko categories for the 131 caps, standing in for the Kite purchase, nothing written:

- 65 of the 82 tokens are on chains CoinGecko's contract lookup covers (Ethereum, Base, Arbitrum). CoinGecko lists 31 of them.
- Results: 8 Within, 2 Outside, 51 now "a quoted term cannot be tested" (the class wording isn't mapped, such as "crypto" or "staked ETH"), 69 still "token not in the facts file", 1 soft words.
- Both new Outsides are wrong or doubtful. Gauntlet USDC RWA says it lends "to Real World Asset collateral markets including private credit and tokenized equities". The live extraction kept only the two examples after "including" and dropped "Real World Asset collateral markets". reUSD is tokenized reinsurance, a real-world asset, yet it comes out Outside of the two examples. AUTO is dust.
- So step 1 alone fixes 10 of 131, and it surfaces a flaw that must be fixed first.

## Step 0: an example is not a limit (code, before anything else)

- A term quoted after "including", "such as", "e.g." or "for example", or joined to such a term by "and" or "or", never gives Outside, as with soft words. It can still give Within.
- This changes today's Gauntlet result: its cbBTC Outside rests on the two examples, so it becomes No call until a reading keeps "Real World Asset collateral markets". cbBTC isn't a real-world asset, so the finding is right in substance, but its quote is wrong.
- About an hour, one added check.

## Step 1: categories for lent tokens (no SERV, no new rule)

- The watcher already buys a queued token's CoinGecko categories through Passport: GeckoTerminal gives the CoinGecko id (free), x402atlas `/coin` gives the categories ($0.005). Run the same purchase for lent tokens, once per token, at most 20 a run.
- Add the class wordings live texts use that `tokens.json` doesn't map yet: "rwa collaterals", "real world asset-backed", "real world assets rwa tokenized" → rwa.
- Cost: about 82 × $0.005 = $0.41, once.
- Expected: about 8 Within. Its real use is supplying the homepage step 2 starts from.

## Step 2: evidence for issuer and token-list terms (Kite and SERV)

For each token step 1 doesn't decide, once:

1. Free, on chain: `name()`, `symbol()`, and ERC-4626 `asset()` for the underlying.
2. Kite: the homepage CoinGecko lists (already in the step 1 purchase). Its page text through Exa contents, $0.001 to $0.003. With no homepage, an Exa search ($0.01) finds candidate pages, but search results are only leads.
3. Pin the page text by its SHA-256, the same way vault texts are pinned.
4. SERV, same model and settings (Shadow Agent, Prompt Guard), the page text delimited as data: the token's issuer, what it holds, and its class from the classes `tokens.json` maps. Each answer quotes the page.
5. Code keeps an answer only if its quote is word for word in the pinned page.

Matching:

- An issuer term ("re.xyz", "Huma", "Saturn") matches the evidence's issuer only if the two names are equal after squashing case and punctuation. No fuzzy matching.
- A token-list term ("USPC", "PST") gives Within only if CoinGecko or the issuer's own page names that symbol for this address. `symbol()` alone never does: matching stays address first.

## When evidence may give Outside

All of these, plus the existing rules (every quoted term says outside; the soft-word guard):

1. The page text is pinned and stored by its SHA-256.
2. The quote is word for word in that pinned text.
3. The quote positively names the token's issuer, what it holds or its class. Missing evidence never gives Outside.
4. The source is CoinGecko or the token's own domain, the homepage CoinGecko lists. Search results never ground an Outside.
5. The record entry carries the evidence hash, URL, purchase transaction and model.

If these aren't all built by the freeze, evidence gives Within or "No call: the evidence says …" with the quote, and writes a proposed `tokens.json` entry. Outside then comes only after you approve that entry: the facts hash changes and the change is checked again.

## Record

- The evidence hash goes into the verdict key, so a queued change recorded as "token not in the facts file" is checked again when evidence arrives, as a category purchase already does.
- RULE_VERSION stays 4: the stored terms don't change, only what is known about tokens. Bumping it would re-read every text (about 150 SERV calls).
- The vault page, paid check and record show one line for an evidence-based result: the quote, its link and the Kite transaction.

## Money and approvals

- The active Passport session (until 19 Nov, $0.01 of $1 spent) is scoped to "CoinGecko token categories for queued Morpho collateral" and to two CoinGecko endpoints. Both steps need one new session: Proviso buys token facts and issuer pages for collateral Morpho vaults lend against, $0.02 a call, $2 total, until 19 Nov. That's a passkey approval only you can give.
- Expected spend: $0.41 for step 1, $0.15 to $0.50 for step 2.
- SERV: about 40 to 50 calls. The credit balance hasn't been checked.

## Acceptance

- Before and after counts of the 131 No calls, and the amount lent behind them, on live data.
- Every new Outside listed for you before deploy.
- 10 evidence-based Withins checked by hand against their pages.
- Two added checks in `src/rules.check.ts`: a quote not in the pinned page is dropped, and search-only evidence can't give Outside.
- Every purchase has a transaction; total spend stays inside the session.
- Existing checks pass.

## Not in scope

- The term-extraction prompt and RULE_VERSION.
- Automatic edits to `tokens.json`.
- Any page change beyond the evidence line.
- Market and adapter caps, new chains, Reppo, the OpenServ market listing.
- The x402 terms, the edge proxy, the soft-word rule.

## Order

Step 0 first, step 1 by 8 Nov, step 2 by 10 Nov, freeze 11 Nov. Steps 0 and 1 ship even if step 2 slips. Step 2's real target is the 69 tokens CoinGecko doesn't list. The 51 unmapped class wordings need `tokens.json` aliases, not evidence, and "crypto" stays unmapped.

## What to say about the sponsors

- Kite pays for token facts and issuer pages, inside a spending limit you approved.
- SERV reads web pages Proviso doesn't control. That's where planted instructions live, and where Prompt Guard does real work. Don't claim SERV makes the reading more accurate: the 5 Nov evaluation found it didn't.
