# Proviso

Proviso checks the collateral a Morpho vault's curator has queued against the vault's own published text, and records a dated result before the change can take effect.

A queued cap is permission to lend, not an allocation. Every result says so.

Live: https://proviso.timidan.xyz

## The first case

К3 cbMaxxxing USDC, curated by K3 Capital on Base, says it lends "to markets collateralized by CB-issued wrappers". On 2 Nov 2026 its curator queued $5M collateral caps for AERO and VVV, neither of them a Coinbase wrapper.

| When (UTC) | What | Where to check |
|---|---|---|
| 2 Nov, 23:18 | Proviso records both as outside the stated text | `proofs/record-2026-11-03.jsonl` |
| 3 Nov, 17:54 | That record's head hash is in Bitcoin block 974419 | `proofs/record-head-bd4507cb.ots` |
| 5 Nov, 13:38 and 13:51 | The waits end; both changes can take effect | the live record |
| 5 Nov, 14:36 | Both caps took effect, with nothing lent against them at that point | the live record |

## Who pays

Agents that move money into vaults pay $0.02 a check over x402, for the queued changes and what the vault lends against now, in USDC on Base or USDC.e on the Kite chain, at `POST https://proviso.timidan.xyz/api/check` (also `/v1/check`, the path Kite's service catalog uses). Reading the record is free.

No outside agent has paid for a check yet. Kite Passport agents can't pay it until Kite lists the host in its catalog, which Kite says takes a pull request. Any other x402 client can pay today.

## Built on

| | What it does here | What we measured |
|---|---|---|
| SERV Reasoning | `gpt-6-luna-serv-kronos` with Shadow Agent and the prompt guard pulls the terms out of each vault text. Code checks every quote. | Not more accurate than the model alone, but more repeatable: on the 54 texts where settings disagreed, the same text gave the same decision 83% of the time, against 61%. The guard blocked 13 of 18 planted instructions. [docs/serv-evidence.md](docs/serv-evidence.md) |
| Kite Passport | The watcher buys a token's CoinGecko categories from x402atlas, a seller in Kite's catalog, for $0.005, in a spending session capped at $1. | First purchase the watcher made itself: kBTC on 5 Nov, Base tx `0xc61b9d5e1c055c5670e7f698b977fffa5a3f37f05ad726ad1722922a21d20230`, recorded with the check it informed. |
| x402 | The paid check, settled through the Pieverse facilitator. A check that fails costs nothing. | First paid check on 6 Nov, which we paid ourselves: $0.02 USDC on Base, answered in 5.5 s, Base tx `0x523b36a7313ab17f79862db39944ff02ace7c5129b4971e22b8943621837cbb9`. |

## Try it

The payment terms, without paying:

```
curl -i -X POST https://proviso.timidan.xyz/api/check \
  -H 'content-type: application/json' \
  -d '{"chainId": 8453, "vault": "0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C"}'
```

Pay with any x402 client and resend with the `PAYMENT-SIGNATURE` header. The reply lists each queued change, its result, the quoted term and every step, marked by who did it: Code, SERV or Kite.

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

`/mcp` serves the same data to agents: `queued_now`, `search_vaults`, `vault`, `check_result` and `live_check`. `agent/deposit-check.ts` is a yield agent that pays for a check through Kite Passport before it deposits; it works once Kite lists the host.
