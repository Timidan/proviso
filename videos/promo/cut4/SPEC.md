# SPEC: Proviso promo, cut 3, version 5, "Who reads the queue?"

Written 10 Nov 2026, from the live product that evening. Version 4 (`renders/proviso-promo-v4-master-4k.mp4`) is kept, with its compositions, SPEC and REVIEW, in `cut3/`. Cuts 1 and 2 are in `cut1/` and `cut2/`.

Why version 5: the product changed on 10 Nov. К3 now answers Hold (its AERO and VVV caps are in effect), a visitor can type a rule of their own, and the counts moved. Every number from bar 11 on is taken again from the live service.

GOAL: a stranger can say what Proviso does after one viewing: "a vault says what it lends against; its curator can queue something else; Proviso compares the queue with the vault's own words, or with your rule, and answers Hold, No call or Go ahead."

OUTPUT: HyperFrames, 1920 x 1080 compositions, 60 fps; master at 3840 x 2160, 60 fps, H.264 CRF <= 16; a 1080p export for X.

TIME: 54.375 s, 29 bars of 1.875 s at 128 BPM (beat 0.46875 s). Every scene starts on a bar. "Hold." on the first drop at 15.0 s, the name on the second at 30.0 s.

## Caption script (written first, plain words, one idea each)

| Bar | Caption | Under it (smaller, only where needed) |
|---|---|---|
| 0-1 | Proviso checks that your vaults do what they say. | |
| 2 | This vault says: Coinbase wrappers. | |
| 3 | Its curator queued AERO and VVV. | |
| 4-5 | Each change waits 3 days. | |
| 6 | That is your time to leave. | |
| 7 | Proviso read it. Its answer: | |
| 8 | Hold. | Do not deposit yet. |
| 9-10 | On record first. Then it took effect. | |
| 11-12 | [OpenServ logo] SERV Reasoning finds the terms. | in К3's own words; then in your rule |
| 13-14 | [Kite logo] Passport pays for the facts. | used when Proviso does not know a token |
| 15 | Code compares each token. | |
| 16 | Proviso reads the queue. | |
| 17 | 150 vaults, every 15 minutes | |
| 18 | Check a Morpho vault yourself. | |
| 19 | Today it answers Hold. | |
| 20 | Or add your own rule. | |
| 21 | Your rule decides: Go ahead. | Without your rule: No call. |
| 22-23 | Or let your agent ask. | |
| 24 | Three answers: | |
| 25 | Checks are free. | |
| 26 | (same) | Agents pay $0.02 a check, / with no limits. |
| 27-28 | Proviso · proviso.timidan.xyz | the two sponsor logos |

The Kite line no longer says "Kite": the logo carries the name (the live site does the same: logo, then "Passport pays for token data"). The OpenServ logo's wordmark says OpenServ and the line names its product, SERV Reasoning, as the live site does.

## Words

One word for one thing:

| Word | Means | Not used |
|---|---|---|
| its own words | the text the vault publishes | stated text, its text on Morpho |
| your rule | what a visitor types in plain words | policy |
| curator | the firm that runs the vault | manager |
| queue | where a change waits before it takes effect | pending, timelock |
| Hold, No call, Go ahead | the answer | verdict, result |
| on record | written to the hash-linked history | logged |

The real pages and replies keep their own wording ("HOLD: AERO, VVV are outside the vault's stated text.").

## Facts on screen, with their source

Live service, fetched 10 Nov 2026 22:43-22:47 UTC (re-fetched before the master; see REVIEW.md):

- `/api/stats`: last run read 150 vaults (22:43 UTC); 52 Kite purchases, $0.26 paid in all, settled on Base (55 and $0.275 at 23:00 UTC; the film shows these, re-checked before the master); 173 term extractions, 160 of them by `gpt-6-luna-serv-kronos` (13 are older rows by `gpt-5.4-mini`, so the film shows 160 as SERV Reasoning's count).
- `POST /vaults/base/0x0548…5A5C/check`, no rule (22:45:40 UTC): К3 cbMaxxxing USDC answers **Hold**: "AERO, VVV are outside the vault's stated text. The vault can lend against AERO, VVV now, with no further wait." Six steps; caps in effect, nothing lent yet: cbLTC Within, cbETH Within, AERO Outside, VVV Outside; 6 tokens lent against, all within.
- `POST /vaults/ethereum/0x5B45…8be7/check` with `{"policy":"Only Bitcoin wrappers and staked ETH."}` (22:45:48 UTC, 0 model calls): Uniswap USDC answers **Go ahead**: "Everything queued, in effect and lent is within your rule, and none of it is outside the vault's stated text." The rule's two terms: "Bitcoin wrappers" (asset class) and "staked ETH" (asset class), read by `gpt-6-luna-serv-kronos` on 10 Nov 22:17 UTC. Eight steps.
- The same vault with no rule (22:46 UTC): **No call**: "The vault's text names no limit on what it lends against."
- `POST /vaults/base/0xAE41…9Edc/check`, no rule (22:46:04 UTC): RockawayX Midas USDC Prime answers **Go ahead**. Its text: "…lending USDC against prime BTC and ETH collateral". The Kite step: WETH's CoinGecko record, bought through Kite Passport 6 Nov 23:28 UTC, categories Base Ecosystem, Bridged WETH, Bridged-Tokens, Base Native; Base tx `0x68957faf…57139fc`. WETH Within "prime BTC and ETH collateral".
- MCP `deposit_check` for К3, no rule (the README's call, 22:46 UTC): answer HOLD, the same message and reasons as the page; checkedAt 22:45:40 UTC; note "A queued cap is permission to lend, not an allocation."
- Price, from the README's "Who pays" and the home page: a check is free on the site and through the MCP server; "An agent that needs no limit on model calls pays $0.02 in USDC over x402."

Unchanged from version 4 and checked against the live home page on 10 Nov: К3's text and its term "CB-issued wrappers — issuer: CB"; AERO and VVV queued 2 Nov, cap 5,000,000 USDC each; the wait 3 days, can take effect 5 Nov 13:51 UTC; recorded Outside 2 Nov 23:18 UTC (check cef46241066c); Bitcoin block 974419, 3 Nov 17:54 UTC; took effect 5 Nov 14:36 UTC, lent 0 USDC. The record rows in bar 16 are real entries from the record as of 9 Nov.

Removed in version 5:

- "61% to 83%, same decision" and the bars that counted it (overstated what was measured).
- 169 extractions and 149,046 tokens (old; and they mixed two models).
- The kBTC purchase ending in No call, 38 purchases, $0.19 and the "$2 spending limit" (the limit is not in the live service or the README).
- "9 Nov: 8 tokens, all within." and the old live check of К3 (it answers Hold now).
- Steakhouse High Yield USDC Edition as the No call case, and К3 as the Go ahead case.
- The agent reply of 9 Nov (Go ahead) and the 9 Nov paid-call line under the price.
- The Telegram shot (bar 21): its bar went to the rule. Its screenshot was the softest image in the film and the alert was not re-checked today.
- "151 vaults" (150 now).

Never on screen: risk, violation, breach, scam, rug, fraud, unauthorized, malicious; anything that accuses K3 or any curator; a wallet address in full; a number not listed here. The Uniswap USDC vault page is not shown (its text uses a banned word); only the home page's check panel is.

## LOOK

Unchanged: plum `#483450`, engraving paper `#F6ECDF`, page white `#FAF8FB`, ink `#211E24`; one highlighter (`#EAD9EE` on light, `#F3CEFF` on dark); IBM Plex Sans 500 and IBM Plex Mono; no glow, gradients, shadows, pills or all-caps.

- **Real pages.** The home page's search card and its check panel are rebuilt from the live page's markup and the current `web/app.css` (scoped under `.pv`), filled with the live replies in the order `web/app.js` renders them: heading, answer word, message, time, steps, result. A large cursor comes in from off screen; each click causes the next thing.
- **Sponsor logos** lead the SERV and Kite sequence titles and sit on the end card. The line beside a logo never repeats the name in it.
- **Spotlight** only in the SERV and Kite sequences.

## SHOTS

| Bars | Time | Caption | What you see |
|---|---|---|---|
| 0-1 | 0.0-3.75 | Proviso checks that your vaults do what they say. | Unchanged. |
| 2-3 | 3.75-7.5 | This vault says: Coinbase wrappers. / Its curator queued AERO and VVV. | Unchanged. |
| 4-5 | 7.5-11.25 | Each change waits 3 days. | Unchanged. |
| 6-7 | 11.25-15.0 | That is your time to leave. / Proviso read it. Its answer: | Unchanged. |
| 8 | 15.0-16.875 | Hold. | Unchanged, on the first drop. |
| 9-10 | 16.875-20.625 | On record first. Then it took effect. | Unchanged. |
| 11 | 20.625-22.5 | [OpenServ] SERV Reasoning finds the terms. | К3's clause lifts out as its term (kept). |
| 12 | 22.5-24.375 | (same) | The camera drops to the visitor's rule; "Bitcoin wrappers" and "staked ETH" are marked and lift out as two terms; then 160 extractions. |
| 13 | 24.375-26.25 | [Kite] Passport pays for the facts. | RockawayX Midas USDC Prime's words, "prime BTC and ETH collateral"; $0.005 goes to x402atlas; WETH's categories come back; WETH: Within, the vault's answer Go ahead; the tx, shortened. |
| 14 | 26.25-28.125 | (same) | 55 purchases; $0.275 in all, settled on Base. |
| 15 | 28.125-30.0 | Code compares each token. | Unchanged (К3: AERO Outside, VVV Outside). |
| 16-17 | 30.0-33.75 | Proviso reads the queue. / 150 vaults, every 15 minutes | The name on the second drop; the count now 150. |
| 18 | 33.75-35.625 | Check a Morpho vault yourself. | The home page's search card. The cursor comes in and clicks "К3 cbMaxxxing USDC"; the vault field fills; the panel opens, "Reading Morpho." |
| 19 | 35.625-37.5 | Today it answers Hold. | The page scrolls to the panel: "Hold" large and first, its message, then the six steps arrive. |
| 20 | 37.5-39.375 | Or add your own rule. | Back up to the card; the cursor clicks the rule field and types "Only Bitcoin wrappers and staked ETH."; then clicks "Uniswap USDC". |
| 21 | 39.375-41.25 | Your rule decides: Go ahead. | The panel: "Go ahead", its message (within your rule), the steps with SERV reading the rule; under the caption, "Without your rule: No call." |
| 22-23 | 41.25-45.0 | Or let your agent ask. | The `claude mcp add` line; the question typed; the live `deposit_check` reply: Hold, the message, the two outside reasons, the eight within, the 3-day wait, the note. |
| 24 | 45.0-46.875 | Three answers: | Hold (К3), No call (Uniswap USDC, no rule: its words name no limit), Go ahead (RockawayX Midas USDC Prime, no rule). All checked 10 Nov. |
| 25-26 | 46.875-50.625 | Checks are free. / Agents pay $0.02 a check, with no limits. | Three lines on plum (the second sentence split in two to stay inside title-safe). A paid check has no limit on model calls and also buys missing token facts through Kite Passport on the spot. |
| 27-28 | 50.625-54.375 | End card | Unchanged. |

Scenes: `open` 0-11.25, `wait` 11.25-15, `hold` 15-20.625, `proof` 20.625-30, `intro` 30-33.75, `live` 33.75-41.25 (was 3 bars, now 4), `ways` 41.25-50.625 (was 6 bars, now 5), `endcard` 50.625-54.375.

## HOW IT MOVES

- Captions arrive a word every third of a beat, except the first caption of a shot entered by a click.
- Every shot is entered through something already on screen; every hold has one thing moving.
- In the live sequence the page scrolls like the real one: down to the panel after a click, up to the card to type the rule.
- Actions have a sound: the clicks on the two chips and the rule field, typing under the rule and the agent's question.

## SOUND

The track and its bar structure are unchanged (HeyGen 39a872d9, 128 BPM): file bars 0-22 straight (film 0-43.125 s), bars 19-22 again (43.125-50.625 s), then the end hit and tail. Effects moved for the new live sequence: clicks at 34.65 s (К3 chip), 38.0 s (rule field) and 38.96 s (Uniswap chip); typing at 38.02 s (the rule) and 41.45 s (the agent's question). The others are where they were.

## QA (frames to look at)

- 21.5 К3's term; 23.3 the rule's two terms; 24.1 "160"; 25.5 WETH and the tx; 27.4 "52", "$0.26".
- 31.9 "150 vaults"; 34.7 cursor on the К3 chip; 36.6 "Hold" in the panel; 38.5 the rule typed; 38.95 the Uniswap click; 40.4 "Go ahead".
- 43.5 the agent's reply; 46.0 three answers; 49.5 the price; 53.5 the end card.
