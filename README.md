<div align="center">

<img src="web/media/favicon.svg" width="72" height="72" alt="Proviso" />

# Proviso

**Check that a Morpho vault does what it says, before your agent deposits.**

<p>
  <img alt="Node.js 22" src="https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white" />
  <img alt="TypeScript, no build step" src="https://img.shields.io/badge/TypeScript-no_build_step-3178C6?logo=typescript&logoColor=white" />
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white" />
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-0-2E7D32" />
  <a href="https://openserv.ai"><img alt="SERV Reasoning" src="https://img.shields.io/badge/OpenServ-SERV_Reasoning-111111" /></a>
  <a href="https://gokite.ai"><img alt="Kite Passport" src="https://img.shields.io/badge/Kite-Passport-111111" /></a>
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-6E56CF" />
  <img alt="x402 v2" src="https://img.shields.io/badge/x402-v2-0052FF" />
</p>

<p>
  <a href="https://proviso.timidan.xyz"><b>Live site</b></a> ·
  <a href="#what-it-found"><b>What it found</b></a> ·
  <a href="#how-it-works"><b>How it works</b></a> ·
  <a href="#use-it"><b>Use it</b></a> ·
  <a href="#built-on-openserv-and-kite"><b>OpenServ and Kite</b></a> ·
  <a href="#run-it-yourself"><b>Run it</b></a>
</p>

<img src="docs/screens/home.jpg" width="840" alt="Proviso's home page: a search box for a vault, an optional rule in plain words, four example vaults, and the line '1,865,675 USDC lent against cbBTC in Gauntlet USDC RWA, 41% of the vault'" />

</div>

---

A Morpho vault publishes what it lends against. Proviso reads those words, reads what the vault has queued, may lend against now and lends against today, and answers **hold**, **no call** or **go ahead**, with the amount and the words it relied on. You can add a rule of your own in plain words, and it holds the vault to that too.

**Live:** [proviso.timidan.xyz](https://proviso.timidan.xyz) · **Alerts:** [t.me/proviso_alerts](https://t.me/proviso_alerts) · **Numbers, live:** [/api/stats](https://proviso.timidan.xyz/api/stats)

Built for OpenServ's SERV Hackathon 02 (Open and Kite tracks), 2 to 15 Nov 2026.

## What it found

**Money lent outside a vault's own words.** Gauntlet USDC RWA on Ethereum, a $4.6M vault, says it lends USDC "to Real World Asset collateral markets including private credit and tokenized equities".

| On 11 Nov 2026 | |
|---|---|
| Lent against cbBTC, a Bitcoin wrapper | about 1,866,000 USDC |
| Share of the vault | 41% |
| Proviso's answer | **Hold**: cbBTC is outside the vault's stated text |
| Where to check | [the vault's page](https://proviso.timidan.xyz/vaults/ethereum/0x18e862e34938db06c9244966a93939e7892f5119), [/api/stats](https://proviso.timidan.xyz/api/stats), and Morpho's own page for the vault |

A second Gauntlet vault with the same wording, USDG Premium on Arbitrum ($84M), has about 1.1M USDG lent against GLV, a GMX liquidity token. A check answers hold there too.

A hold says the lending does not match the words. It does not say cbBTC is worse collateral than the rest of the vault: Proviso compares words with tokens and nothing else. The answer also says what it could not place. In Gauntlet USDC RWA that is another 40% of the vault, lent against a Pendle token on reUSD.

![The home page block for Gauntlet USDC RWA, with the vault's text and its term marked, and the table of money lent outside the stated text](docs/screens/found.png)

**A change caught before it took effect.** К3 cbMaxxxing USDC (on Morpho its name starts with a Cyrillic К), run by K3 Capital on Base, holds about $3.7M. Its text says it lends "to markets collateralized by CB-issued wrappers". On 2 Nov 2026 it queued lending limits of 5,000,000 USDC each for AERO and VVV, neither of them a Coinbase wrapper.

| When (UTC) | What | Where to check |
|---|---|---|
| 2 Nov, 23:18 | Proviso records both as outside the stated text | [`proofs/record-2026-11-03.jsonl`](proofs/record-2026-11-03.jsonl) |
| 3 Nov, 17:54 | That record's head hash is in Bitcoin block 974419 | [`proofs/record-head-bd4507cb.ots`](proofs/record-head-bd4507cb.ots) |
| 5 Nov, 13:38 and 13:51 | The waits end; both changes can take effect | [the live record](https://proviso.timidan.xyz/history) |
| 5 Nov, 14:36 | Proviso sees both limits in effect, with nothing lent against them | [the live record](https://proviso.timidan.xyz/history) |

Each limit is larger than the vault, so the vault may now lend its whole balance against either token with no further wait. On 11 Nov nothing is lent against either. A check of К3 answers hold, and says nothing is lent yet.

## The problem

On a Morpho Vault V2, whoever runs the vault can raise the limit on how much it lends against a token. Each raise waits in a queue first, so depositors have "time to intervene or withdraw their assets", in Morpho's own words. Each vault sets its own wait, and a new vault starts with none. On 10 Nov the 150 vaults Proviso tracks waited 3 to 14 days.

Nobody reads that queue against what the vault said it would do. An agent that deposits for a user reads a yield and a name. Proviso reads the vault's own description, pulls out the limit it states, and compares it with the tokens.

## How it works

```mermaid
flowchart LR
  M[Morpho API] --> W[Watcher, about every 15 minutes]
  M --> L[Live check, on request]
  W --> S[SERV Reasoning reads the text]
  L --> S
  S --> C[Code checks each quote and compares each token]
  K[Kite Passport buys a token's record] --> C
  C --> P[SERV second pass, before any go ahead]
  P --> A[Hold, no call or go ahead]
  W --> R[Hash-linked record]
```

1. **Read Morpho.** The watcher lists every Vault V2 of $500k or more that publishes a text (150 vaults, $5.48B, on 10 Nov), pins each text by its SHA-256 hash, and reads each vault's queue, its limits in effect and what it lends against. A live check does the same for one vault on request, including the older Vault V1.
2. **Read the words.** SERV Reasoning pulls the categorical terms out of the text: a named issuer, a named token list, or a named asset class. Each text is read two or three times and a term is kept only when two reads agree. Soft words such as "blue chip" are not terms.
3. **Check the quote.** Code drops any term whose quote is not in the text word for word.
4. **Place the token.** Code compares each token with the terms, using the facts in [`data/tokens.json`](data/tokens.json), keyed by chain and address. When the facts can't place a token, Proviso buys its CoinGecko record through Kite Passport.
5. **Check the reading again.** Before any go ahead, SERV is asked one more question about the reading the code is about to use: would it accept collateral the text does not allow? Two answers must agree.
6. **Answer, and keep a record.** One answer for the vault, with every step marked Code, SERV or Kite. The watcher appends each queued change's result to a hash-linked record and follows it after its wait.

![A live check of Gauntlet USDC RWA: the stated text with its term marked, the answer Hold with the amount, the steps marked Code, SERV or Kite, and each lending limit with its result](docs/screens/check.png)

### Three answers

| Answer | When |
|---|---|
| **Hold** | A token that is queued, has a limit in effect, or is lent against is outside the vault's text or your rule. The answer gives the amount lent against it and its share of the vault, or says nothing is lent yet. |
| **No call** | Proviso cannot vouch for the vault: it can't place a token, the text names no limit it can test, the vault lends through another vault, or its limits can be raised with no wait. |
| **Go ahead** | Everything queued, in effect and lent is within the words, and the second pass found nothing the reading left out. It covers the match between collateral and words only. |

### Your own rule

More than half of the vault texts Proviso has read name no limit it can test. A check can carry your own rule in plain words, at most 400 characters: "Only Bitcoin wrappers and staked ETH." SERV Reasoning reads the rule exactly as it reads a vault's text, and code compares every token with it. Write a rule as one plain list. Proviso reads "never accept X" as a ban on X, and gives no call when it meets a condition it knows it cannot read.

## Built on OpenServ and Kite

Counts are from [/api/stats](https://proviso.timidan.xyz/api/stats) on 11 Nov 2026, 11:16 UTC. They keep moving; that address has today's.

| What | Where | What it does here | Measured |
|---|---|---|---|
| **SERV Reasoning**, inference API | [`extract`](src/rules.ts) | Reads every vault text and every caller's rule into quoted terms. Called live whenever a new text or rule arrives. | 326 readings stored, 313 by the current model, `gpt-6-luna-serv-kronos` |
| **Shadow Agent** | [`call`](src/rules.ts) | A second agent checks each reply against a hint (every quote must be in the text word for word) before it is returned. With it and the guard on, two reads of the same text agree far more often, so a stored reading does not flip between runs. | Two runs agreed on whether a text has a term on 45 of 54 texts, against 33 for the plain model |
| **Prompt guard** | [`call`](src/rules.ts) | The text is written by the party being checked, so it goes in as fenced data behind the guard. | Refused 6 of 9 runs of planted instructions; no setting obeyed one |
| **Second pass** on SERV | [`confirmFor`](src/rules.ts) | The gate before any go ahead: would the reading accept collateral the text does not allow? | On 18 readings written to be unsafe, the live setting never answered "safe" in 36 answers; the plain model did 4 times, enough to clear two |
| **OpenServ x402 Agent Market** | [`src/mcp.ts`](src/mcp.ts) | Proviso's MCP server is connected to an OpenServ agent, which answers the paid listing ["Proviso vault check"](https://platform.openserv.ai/workspace/paywall/08aad2b0042a454f842a1975bcf9fcbf). | Verified with our own paid call on 9 Nov (Base tx `0x645d1d55…f91f`), settled in 40 seconds |
| **Kite Passport** | [`src/kite.ts`](src/kite.ts) | Proviso's own agent buys a token's CoinGecko record from x402atlas, a seller in Kite's catalog, when the facts can't place the token. It pays $0.005 a record inside a $2 session its owner approved. The watcher does this each run, and a paid check does it on the spot. | 64 records, $0.32 in all, settled on Base. Five tokens entered the facts file from these records |
| **x402 on the Kite chain** | [`ACCEPTS`](src/api.ts) | A check can be paid in USDC.e on the Kite chain or USDC on Base, through the Pieverse facilitator. Payment settles only after the vault has been read. | First paid check on 6 Nov: $0.02, answered in 5.5 s (Base tx `0x523b36a7…cbb9`) |

Two things we report as they are. The SERV features did not make a single reading more accurate than the plain model; what they gave us is readings that repeat and a second pass that did not clear an unsafe reading. And a buyer cannot pay Proviso through Passport: on 4 Nov a session refused with `host_not_in_executable_catalog`, because Passport pays only hosts in Kite's catalog. So Proviso is a Passport buyer. The full account, with every raw reply, is in [docs/serv-evidence.md](docs/serv-evidence.md) and [docs/serv-eval](docs/serv-eval).

## Use it

**On the web.** Open [proviso.timidan.xyz](https://proviso.timidan.xyz), type a vault's name or address, add a rule if you want one, and read the answer. A wallet address lists the Morpho vaults that wallet holds.

**From an agent, over MCP.** No key.

```bash
claude mcp add --transport http proviso https://proviso.timidan.xyz/mcp
```

```bash
codex mcp add proviso --url https://proviso.timidan.xyz/mcp
```

The tool to call before a deposit is `deposit_check`. It takes a vault by name, or by chain and address, and an optional `policy`:

```bash
curl -s https://proviso.timidan.xyz/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"deposit_check","arguments":{"name":"Gauntlet USDC RWA"}}}'
```

```bash
curl -s https://proviso.timidan.xyz/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"deposit_check","arguments":{"chain":"base","address":"0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C","policy":"Only Bitcoin wrappers and staked ETH."}}}'
```

The other tools are `live_check` (every step), `queued_now`, `search_vaults`, `vault`, `wallet` and `check_result`. [llms.txt](https://proviso.timidan.xyz/llms.txt) describes every field.

**The paid check, over x402.** This shows the payment terms without paying:

```bash
curl -i -X POST https://proviso.timidan.xyz/api/check -H 'content-type: application/json' -d '{"chain":"base","address":"0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C"}'
```

Add `"policy": "…"` for your own rule. Pay with any x402 v2 client and send the request again with the `PAYMENT-SIGNATURE` header.

**From a terminal.**

```bash
PROVISO_URL=https://proviso.timidan.xyz node bin/proviso.ts check 0x18e862e34938db06c9244966a93939e7892f5119 --chain ethereum
```

## Pricing

Proviso is free until 25 November 2026. From then an agent pays $0.02 a check, over x402 in USDC on Base or USDC.e on the Kite chain, or through the listing on OpenServ's x402 Agent Market. The check on the web page stays free for people.

| | Free | Paid, $0.02 |
|---|---|---|
| Where | The web page; the MCP tools until 25 Nov | `POST /api/check`; the OpenServ listing |
| Model calls | Sixty an hour shared by everyone, about ten new texts or rules | No limit |
| Token records | Reads the ones already bought | Buys up to three missing ones through Kite Passport |
| Same vault again | Once a minute for each vault and rule | No limit |

The buyers we have in mind are products that deposit into Morpho vaults for their users and let users set limits, such as [Brahma's Morpho Agent](https://www.brahma.fi/blog/introducing-the-morpho-agent-built-on-consolekit), and agents built on Coinbase AgentKit's [Morpho deposit action](https://github.com/coinbase/agentkit/tree/main/typescript/agentkit/src/action-providers/morpho).

Where this stands today: five checks have settled, all paid by us while testing. No outside buyer yet, and no paid check has run since record buying was added. The page's check route turns away a caller that does not look like the page, but a header is all that tells them apart; the price is enforced on the agent routes, and the page is held down by its limit. The OpenServ listing's calls take the paid path once the server's market key (`MARKET_KEY`) is set.

## Evidence you can check

**The record.** Every result for a queued change is one line in a hash-linked file. The head of 3 Nov is anchored in Bitcoin.

```bash
node src/verify.ts proofs/record-2026-11-03.jsonl
```

```bash
ots verify -d bd4507cb23920f77b24f986f43f444071d10a14e40bbb7bb9cf1b9b72693fcf8 proofs/record-head-bd4507cb.ots
```

The first command checks every link and prints the head hash. The second needs the OpenTimestamps client and a Bitcoin node, and shows the attestations in blocks 974419, 974423 and 974430. The live record is at [/history.jsonl](https://proviso.timidan.xyz/history.jsonl).

**The readings.** Each measurement in the table above has its raw replies and a script that recounts them:

```bash
node docs/serv-eval/v5/score.mjs
```

```bash
node docs/serv-eval/second-pass/score.mjs
```

**The live numbers.** [/api/stats](https://proviso.timidan.xyz/api/stats) gives the vaults with money lent outside their text, the limits in effect outside it, the run count, the stored readings, the second-pass counts and every Kite purchase with its transaction. On 11 Nov, 11:16 UTC: 737 runs since 3 Nov, 150 vaults in the last one, 6 vaults on hold with no rule sent, and 50 readings through the second pass (47 clear).

## Run it yourself

Needs Node 22.18 or later. There is nothing to install and nothing to build: Node runs the TypeScript directly, and the only database is `node:sqlite`.

```bash
cp .env.example .env
```

Put your SERV key in `.env`, then start the pages, the paid check, `/mcp` and the watcher on port 8080:

```bash
npm run serve
```

```bash
npm run check
```

The watcher's first run reads every vault and takes a few minutes; until it finishes, the home page says its data is not available yet, and the docs and API pages already work.

`npm run check` runs the matching, answer, Morpho, alert, purchase and payment checks. They run on stubs and fixtures, not on SERV, Kite or a facilitator. With Docker: `docker compose up -d --build`.

| Variable | What it does |
|---|---|
| `SERV_API_KEY` | Reads new texts and rules through SERV Reasoning. Needed for anything but stored readings |
| `X402_PAY_TO` | The address paid checks are paid to. Without it `/api/check` answers 503 |
| `X402_FACILITATOR` | The x402 facilitator. Defaults to Pieverse |
| `PUBLIC_URL` | The site's own address, used in payment terms, alerts and tool descriptions |
| `MARKET_KEY` | A secret for OpenServ's listing: calls to `/mcp?key=…` take the paid path |
| `KPASS_HOME` | A signed-in Kite Passport CLI with an approved session. Without it no record is bought |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Alerts for each new outside result and what became of it |
| `PORT`, `WATCH` | The port (8080), and `WATCH=0` to serve pages without the watcher |

## Repo map

| Path | What lives there |
|---|---|
| [`src/server.ts`](src/server.ts) | The HTTP server: pages, the web check and its limits, `/api/stats`, and it starts the watcher |
| [`src/watch.ts`](src/watch.ts) | The watcher: reads Morpho, pins texts, records queued changes, buys records, makes the second pass ahead of time |
| [`src/morpho.ts`](src/morpho.ts) | The Morpho reader for Vault V2 and V1. Fails on missing or cut-off data instead of reading it as empty |
| [`src/rules.ts`](src/rules.ts) | The SERV calls, the agreed reads, the second pass, and the matcher that places a token against a text |
| [`src/check.ts`](src/check.ts), [`src/decide.ts`](src/decide.ts) | One live check with every step, and the rule that turns it into hold, no call or go ahead |
| [`src/kite.ts`](src/kite.ts) | Kite Passport purchases of token records |
| [`src/api.ts`](src/api.ts), [`src/mcp.ts`](src/mcp.ts) | The paid x402 route and the MCP server |
| [`src/pages.ts`](src/pages.ts), [`web/`](web) | Server-rendered pages, one stylesheet, one script, `llms.txt` |
| [`src/data.ts`](src/data.ts), [`data/tokens.json`](data/tokens.json) | The stored snapshot and stats; the token facts, each with its source |
| [`src/*.check.ts`](src) | The check scripts behind `npm run check` |
| [`bin/proviso.ts`](bin/proviso.ts) | The terminal client |
| [`proofs/`](proofs) | The record as anchored on 3 Nov, and its OpenTimestamps file |
| [`docs/serv-evidence.md`](docs/serv-evidence.md), [`docs/serv-eval/`](docs/serv-eval) | What SERV did and did not do here, with every raw reply |
| [`videos/promo/`](videos/promo) | The source of the 54-second film |

## Limits

**What a go ahead does not cover**

- It covers collateral against words. It does not read loan-to-value limits, oracles, liquidity, who may allocate, or the vault's gates and other timelocks.
- The watcher and the record cover Vault V2 only; a V1 vault is checked live. Only collateral limit increases count. A change first seen after its wait ended gets no result.
- Collateral with under 0.001% of the vault lent against it is left out as dust, and the check names what it left out.
- If Morpho's reply is incomplete (a limit with no token, a queued change it could not decode, a list cut short), the check fails or gives no call. Missing data is never read as an empty vault.

**How a text is read**

- A hold rests on the vault's own quoted term and gets no second pass. A quoted term puts a token outside only when its sentence is about collateral.
- Terms of the same kind are read as alternatives ("Bitcoin wrappers and staked ETH") unless the text says every token "must" meet one. Other ways of narrowing a rule may not be noticed, so write a rule as one plain list.
- A term joined to soft words ("blue chip crypto and RWA"), given as an example ("including", "such as"), given as a range ("from Bitcoin wrappers to staked ETH"), or given in a sentence about how the money is split today never puts a token outside.
- An exclusion ("except", "never", "prohibited") anywhere in a text stops a term from giving within, because Proviso does not read all that an exclusion takes out. A token named in a plain ban is outside.
- A vague limit such as "exclusively blue-chip collateral" is a limit Proviso cannot test, and reads as none.
- The model can read the same text differently on another run. Only agreed terms are kept, stored terms don't change, and a new rule version reads again.

**Tokens and facts**

- [`data/tokens.json`](data/tokens.json) is small and written by us: 95 tokens by address, 23 by CoinGecko id. Of the 55 added on 11 Nov, 33 carry a "Source:" line with the page that ties the address to its issuer, 17 Pendle tokens were checked against Pendle's own asset list, and 5 were entered from the CoinGecko record Proviso bought for that contract. Classes are our reading of those pages, not an audited source. Where a careful person could argue either way, the class is left open and the token gets no call.
- A token's symbol is never its identity. Matching uses the address, then the CoinGecko id of the bought record; a record's homepage counts only on a domain the facts list for that issuer.
- A token that is a claim on another issuer's token, such as a Pendle principal token on reUSD, is within a term only by its own issuer, class or name.
- CoinGecko's categories alone never put a wrapped, bridged or staked token outside a class, nor any token outside a real-world-asset term.

**The record**

- Texts are pinned from the first read; old results stay if a vault changes its text.
- "Took effect" means the limit now equals the queued value. One that took effect and was changed again before the next read is shown as withdrawn.
- The record is unsigned, and its holder could rewrite any entry after the anchored 3 Nov head.
- A result compares words with a token. It says nothing about intent or loss, and it is not advice.
