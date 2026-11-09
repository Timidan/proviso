# Proviso

Before an agent deposits into a Morpho vault, Proviso checks what the vault's curator has queued, and what the vault lends against now, against the vault's own published text. It answers **hold**, **no call** or **go ahead**, and keeps a dated, hash-linked record of every queued change it checked.

Live: https://proviso.timidan.xyz · Alerts: https://t.me/proviso_alerts

## Why it matters

A Morpho Vault V2 curator can't raise a collateral cap at once. The change waits in a queue, for days on most vaults, so depositors have "time to intervene or withdraw their assets", in Morpho's own words. Once the cap takes effect, the vault's allocator can move deposits into those markets with no further wait. The queue is the depositor's exit window, and it only helps if someone reads it.

Proviso reads it for every Morpho Vault V2 of $500k or more that publishes a text (151 vaults), every 15 minutes. A queued cap is permission to lend, not an allocation. Every result says so.

## The first case

К3 cbMaxxxing USDC, curated by K3 Capital on Base, says it lends "to markets collateralized by CB-issued wrappers". On 2 Nov 2026 its curator queued $5M collateral caps for AERO and VVV, neither of them a Coinbase wrapper.

| When (UTC) | What | Where to check |
|---|---|---|
| 2 Nov, 23:18 | Proviso records both as outside the stated text | `proofs/record-2026-11-03.jsonl` |
| 3 Nov, 17:54 | That record's head hash is in Bitcoin block 974419 | `proofs/record-head-bd4507cb.ots` |
| 5 Nov, 13:38 and 13:51 | The waits end; both changes can take effect | the live record |
| 5 Nov, 14:36 | Both caps took effect, with nothing lent against them at that point | the live record |

## Who pays

Agents that move money into vaults, before they deposit: $0.02 a check, in USDC on Base.

| Where | What it answers |
|---|---|
| OpenServ's x402 Agent Market: [Proviso vault check](https://platform.openserv.ai/workspace/paywall/08aad2b0042a454f842a1975bcf9fcbf) | HOLD, NO CALL or GO AHEAD, each token with its result and quoted term, and a link to the steps. Send `{"vault": "0x…", "chain": "base"}` as the payload. |
| `POST https://proviso.timidan.xyz/api/check` (also `/v1/check`), over x402 | The full check: every step, each queued change and each collateral lent now, with its result. USDC on Base or USDC.e on the Kite chain. |
| MCP server, free, no key | The same answer through `deposit_check`, one run per vault per minute, plus the record and a wallet's vaults. |

Settled so far: five checks, all paid by us while testing. The first went through `/api/check` on 6 Nov. On 9 Nov a paid call through OpenServ's market answered GO AHEAD for К3 cbMaxxxing USDC in 40 seconds (Base tx `0x645d1d554b68e4c61ed900be20ee766544acdbb17263d2f35d7196dca577f91f`). No outside buyer yet.

## What each sponsor gets, in numbers

As of 9 Nov 2026.

| | What it does here | Numbers |
|---|---|---|
| SERV Reasoning | `gpt-6-luna-serv-kronos` with Shadow Agent and the prompt guard pulls the terms out of each vault text; code checks every quote. Curators write those texts, so they go in as delimited data behind the guard. | 169 extractions in production (156 on kronos), 149,046 tokens, and 808 more calls comparing settings. Not more accurate than the model alone, but more repeatable: the same text gave the same decision 83% of the time, against 61%. The guard blocked 13 of 18 planted instructions. [docs/serv-evidence.md](docs/serv-evidence.md) |
| OpenServ platform | Proviso's MCP server is connected to an OpenServ agent, which answers the paid "Proviso vault check" on the x402 Agent Market. | Listed and verified with a paid call on 9 Nov; the agent is submitted for OpenServ's review. |
| Kite Passport | The watcher buys a token's CoinGecko categories from x402atlas, a seller in Kite's catalog, once per token, in a Passport session capped at $2. | 38 purchases, $0.19 in all, settled on Base. The first, kBTC on 5 Nov: tx `0xc61b9d5e1c055c5670e7f698b977fffa5a3f37f05ad726ad1722922a21d20230`. |
| x402 | The paid check, settled through the Pieverse facilitator. A check that fails costs nothing. | First paid check on 6 Nov: $0.02 USDC on Base, answered in 5.5 s, tx `0x523b36a7313ab17f79862db39944ff02ace7c5129b4971e22b8943621837cbb9`. |

## Real data, real decisions, auditable steps

That's OpenServ's brief for the build. Where each part is:

- **Real data:** Morpho's own API, 151 vaults every 15 minutes, 566 runs since 2 Nov. Nothing is seeded.
- **Real decisions:** each queued change is Outside, Within or No call against the vault's text, and an agent about to deposit gets HOLD, NO CALL or GO AHEAD.
- **Auditable steps:** every step is marked by who did it (Code, SERV or Kite), every result goes into a hash-linked record, and the 3 Nov record head is anchored in Bitcoin.

## Try it

The payment terms, without paying:

```
curl -i -X POST https://proviso.timidan.xyz/api/check \
  -H 'content-type: application/json' \
  -d '{"chainId": 8453, "vault": "0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C"}'
```

Pay with any x402 client and resend with the `PAYMENT-SIGNATURE` header. The reply lists each queued change, its result, the quoted term and every step, marked by who did it: Code, SERV or Kite.

Or ask for one answer, free, from any MCP client:

```
claude mcp add --transport http proviso https://proviso.timidan.xyz/mcp
```

Then ask "Should my agent deposit into К3 cbMaxxxing USDC?" and it calls `deposit_check`.

## How it works

Every 15 minutes the watcher:

1. Lists Morpho Vault V2s of $500k or more that publish a text, and pins each text by its SHA-256 hash.
2. Reads each vault's queued collateral cap increases. The caps from one transaction on one token are one change.
3. Once per text version, asks SERV to pull out the categorical terms: a named issuer, a named token list, or a named asset class. The text goes in delimited, as data. Soft words such as "low-risk" or "blue chip" are not terms.
4. Drops any term whose quote is not word for word in the text.
5. Compares the queued token with the terms. Issuers and token lists use `data/tokens.json`, facts keyed by chain and address. Asset classes use the token's CoinGecko categories: GeckoTerminal's free API gives the token's CoinGecko id, and the categories are bought through Kite Passport, once per token.
6. Appends the result to a hash-linked record. Each entry holds the vault, curator, quoted term, token, transaction, the time the change can take effect, the text hash, rule version, model, and the previous entry's hash.
7. Follows each recorded change after its wait: whether it can take effect, took effect or was withdrawn, with the cap and the amount lent at that moment.
8. Compares every collateral each vault lends against now with the same terms, buying the categories of lent tokens the same way, 20 a run. The vault page, the home page and the paid check show it; it changes with every read and is not recorded.

A change recorded again, under a new rule version, facts file or category purchase, shows only its newest result. Older ones stay in the record.

## Results

- **Outside the stated text:** every quoted term says the token is outside.
- **Within:** the token fits at least one quoted term.
- **No call:** no categorical term, a token the facts don't cover, or a term the code can't test.

Before an agent deposits, these become one answer: **hold** if anything queued or lent now is Outside, **no call** if anything is No call, otherwise **go ahead** (`src/decide.ts`).

By 9 Nov, Proviso had recorded 21 distinct queued changes. 16 were on vaults whose text names nothing a token can be checked against, 2 were Outside (К3's AERO and VVV), and 3 were No call because a token or a term couldn't be placed. Most curators' texts promise nothing a depositor could hold them to.

## Limits

- Morpho Vault V2 only, and only collateral cap increases. Timelock, gate, adapter and penalty changes are ignored.
- A change first seen after its wait ended gets no result. Changes recorded in time keep being followed.
- A term joined to soft words by "and" or "or", as in "blue chip crypto and RWA", never gives Outside: the text also allows collateral it names only in soft words. The check looks a few words either side of the quote.
- A term the text gives as an example, after "including", "such as" or "e.g.", never gives Outside, unless "only" or "exclusively" makes it a limit. It can still give Within.
- Asset classes decide only when `data/tokens.json` maps them: Bitcoin wrappers, liquid staking tokens, real-world assets and yield-bearing stablecoins. "Staked ETH" isn't mapped, because CoinGecko's staking categories don't say which asset is staked.
- A wrapped, bridged or staked token is never outside a class on its categories alone, since CoinGecko doesn't say what it holds. A token CoinGecko doesn't list gives No call. Categories alone never put a token outside a real-world-asset term either: CoinGecko files some, such as reUSD (tokenized reinsurance), as stablecoins.
- The issuer and token facts are small: Coinbase wrappers, the two tokens called AERO, and VVV. cbBTC and cbETH also say what they hold, so cbBTC is outside an RWA term and within a list that names BTC. K3's AERO at `0x3f5bF3EdAc59d650D8fDf9657a71F2f904A3a4Ee` is listed by CoinGecko as Aero, not Aerodrome Finance's AERO at `0x940181a94A35A4569E4529A3CDfB74e38FD98631`.
- Matching uses the token's address. The right symbol at another address gives No call.
- The model can read the same text differently on another run. Stored terms don't change; a new rule version reads again. The current setting takes a non-limit as a term more often than the strict-schema setting did. Outside still needs every quoted term to agree, and an unmapped class never decides.
- Texts are pinned from the first read. A curator can change a text later; old results stay.
- The record is hash-linked but unsigned, and its holder could rewrite it. Only the 3 Nov snapshot is anchored in Bitcoin.
- A failed SERV call, a reply that isn't JSON, or a text the prompt guard blocks records nothing. The next run tries again.
- A result compares words with a token. It says nothing about intent, risk or loss.

## Verify the record

```
node src/verify.ts proofs/record-2026-11-03.jsonl
ots verify -d bd4507cb23920f77b24f986f43f444071d10a14e40bbb7bb9cf1b9b72693fcf8 proofs/record-head-bd4507cb.ots
```

The first command checks every link and prints the head hash. The second needs the OpenTimestamps client and a Bitcoin node, and shows the attestations in blocks 974419, 974423 and 974430.

## Run it yourself

Needs Node 22.18 or later and a `SERV_API_KEY` in `.env`.

```
node --env-file=.env src/server.ts     # pages on :8080, the paid check, /mcp, and the watcher every 15 minutes
node src/rules.check.ts                # matching checks
node src/morpho.check.ts               # after-the-wait checks
PROVISO_URL=http://localhost:8080 node bin/proviso.ts queued
```

`X402_PAY_TO` sets the address paid checks go to. Category purchases run only where `KPASS_HOME` points at a signed-in Kite Passport CLI with an approved session. `compose.yaml` and the `Dockerfile` are what the live server runs.

`TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` turn on alerts to one public Telegram channel: each new outside result, and later whether it took effect or was withdrawn. `PUBLIC_URL` sets the check links (default https://proviso.timidan.xyz). `node --env-file=.env src/telegram.ts "text"` sends a test message.

`/mcp` serves the same data to agents: `queued_now`, `search_vaults`, `vault`, `wallet`, `check_result`, `deposit_check` and `live_check`. `agent/deposit-check.ts` is a yield agent that pays for a check through Kite Passport before it deposits, and answers hold, no call or go ahead; Passport will pay the host once Kite lists it.
