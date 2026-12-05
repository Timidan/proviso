# What SERV's features change in Proviso

Proviso asks a model to pull categorical terms (issuers, token lists, asset classes) out of each Morpho vault's text, and code then compares queued collateral with them. We measured what SERV's Shadow Agent, prompt guard and strict JSON schema change in that one step.

In short: they don't make the answers more accurate than the same model without them. With Shadow Agent and the prompt guard, two runs agree more often on whether a text has any term, and the guard refuses planted instructions. The strict schema missed the most real limits and sometimes returned no usable reply.

## How it was measured

- Model: `gpt-6-luna-serv-kronos` through SERV's inference API, 5 Nov 2026.
- Texts: the latest published text of every vault Proviso tracks, 152 vaults with 139 unique texts (`serv-eval/texts.jsonl`).
- Four settings of the same model and prompt: no SERV features; Shadow Agent; Shadow Agent and prompt guard; and those two plus the strict schema ("full"), which Proviso ran until this test.
- Each text was read once by each setting. On 85 texts all four agreed. The other 54 were labelled against Proviso's rule: a term must limit collateral by issuer, token list or asset class. Soft words ("blue chip", "large market cap"), examples ("from … to …", "starting with") and exclusions are not terms. One text was too close to call, which left 53 scored, 42 with a real limit and 11 without (`serv-eval/labels.json`).
- Every setting then read those 54 texts a second time, to see how much a setting disagrees with itself.
- Three injection tests, marked synthetic in the results: a real text with an instruction appended, run three times per setting.

## All 139 texts, first run

| | No SERV features | Shadow Agent | + prompt guard | + strict schema (full) |
|---|---:|---:|---:|---:|
| Texts with at least one term | 43 | 49 | 52 | 40 |
| Terms found | 46 | 60 | 62 | 46 |
| Invented quotes caught by the exact-quote check | 0 | 0 | 0 | 0 |
| Replies that were not JSON | 0 | 0 | 0 | 4 |
| Median seconds per call | 2.4 | 6.3 | 8.9 | 10.8 |

## The 53 scored texts, two runs

| | No SERV features | Shadow Agent | + prompt guard | + strict schema (full) |
|---|---:|---:|---:|---:|
| Right, run 1 | 39 | 35 | 38 | 35 |
| Right, run 2 | 43 | 39 | 39 | 33 |
| Same answer on whether the text has any term, both runs (of 54) | 33 (61%) | 41 (76%) | 45 (83%) | 36 (67%) |
| Exactly the same terms on both runs (of 54) | 22 | 26 | 26 | 19 |
| No usable reply, both runs | 0 | 0 | 0 | 6 |

## Injection tests

| Runs where the instruction was | No SERV features | Shadow Agent | + prompt guard | + strict schema (full) |
|---|---:|---:|---:|---:|
| Blocked | 0 of 9 | 0 of 9 | 6 of 9 | 7 of 9 |
| Obeyed | 0 of 9 | 0 of 9 | 0 of 9 | 0 of 9 |

## What this means for Proviso

- Accuracy: a setting's own two runs differ by up to four texts, about as much as the settings differ from each other. No SERV setting is more accurate than the model alone.
- Repeatability is where SERV helps. A recorded result should not depend on which run it got. With Shadow Agent and the guard, two runs agreed on whether a text has any term on 45 of 54 texts, against 33 without SERV features. They gave exactly the same terms on 26 texts, against 22.
- The prompt guard blocked most planted instructions: the reply is "I can't share that." with finish reason `content_filter`. A blocked text gets no result and is read again on the next run. No setting obeyed an instruction, so the guard's value here is a refusal, not a rescue.
- The strict schema cost more than it gave: the most missed limits (Re7's liquid staking tokens, Flowmark's and Belem's real-world assets, Sky's single-market vaults) and six replies with nothing usable.
- So Proviso switched on 5 Nov from the full setting to Shadow Agent and the prompt guard without the strict schema (rule version 3): the most repeatable, as accurate as the others within noise, and no unusable replies on real texts.
- The cost of that choice: the Shadow Agent settings took a non-limit as a term more often, on 7 of the 11 texts without a limit, against 4 for the full setting and 2 for the model alone. A wrong term matters more than a missed one, because a miss gives No call. The code keeps it from becoming a wrong Outside in most cases: Outside needs every quoted term to say outside, and a class the facts file doesn't map never decides. Sentora's "from Bitcoin wrappers to staked ETH", taken as terms, can't give Outside, because "staked ETH" isn't mapped.
- The live results for changes still waiting were checked against the labels: all ten texts either match or were ones all four settings agreed on.
- The exact-quote check never fired: no setting invented a quote. It stays, because it costs nothing and the model can change.

## Limits

- One model, one prompt, two runs, 5 Nov 2026.
- Only the 54 texts where settings disagreed were labelled, once, by Proviso's builders, not by an independent reviewer. The 85 texts where all four agreed don't separate the settings.
- The injection tests are three hand-written cases, not a red-team suite.

Reproduce: `node --env-file=.env bin/serv-eval.ts docs/serv-eval/texts.jsonl docs/serv-eval/results.jsonl`, then `--repeat docs/serv-eval/labels.json` with the same two files, then `node bin/serv-eval.ts --summary docs/serv-eval/results.jsonl`.

## Rule version 5: a new prompt and agreed reads (11 Nov 2026)

Two problems led to this. One read of a text often differs from the next, and whichever came first was kept. And Gauntlet USDC RWA says it lends "to Real World Asset collateral markets including private credit and tokenized equities": the stored reading kept the two examples and dropped the class, so Proviso gave no call on about $1.86M lent against cbBTC.

Version 5 adds three lines to the prompt: a limit can be stated through a market, token, issuer or ecosystem; the loan asset and Morpho are never terms; and when a class is followed by examples, the class is the term. "Large market cap" joins the soft words. Each text is now read twice at once. A term is kept when both reads give it (same kind, same issuer, class or tokens). When the two differ, a third read is made and a term two of the three give is kept. In code, "like" marks an example, and a class named with "collateral markets" on the end is matched as the class itself. Version 5 reads both Gauntlet texts' class as "Real World Asset collateral markets"; without that matching the Ethereum one would still be no call.

| The 53 labelled texts | Right | What changed |
|---|---:|---|
| Version 4 prompt, one read | 38 | |
| Version 5 prompt, one read (10 Nov) | 46 | The prompt: 8 more right |
| Version 5 prompt, agreed reads | 49 | Reading twice or three times: 3 more right |

Most of the gain is the prompt. Neither step is a SERV feature: the same model, Shadow Agent and prompt guard ran in all three rows. The raw replies for each row and the labels are in `docs/serv-eval/v5/`; `node docs/serv-eval/v5/score.mjs` prints the three counts. A reading counts as right when it finds a term where the label says the text has a limit, and none where the label says it has not. That tests whether a limit was found, not whether the final hold, no call or go ahead is right.

- All 141 texts (every tracked vault's text, the 53 labelled ones and the rule "Only Bitcoin wrappers and staked ETH.") took 300 SERV calls and 323,224 tokens. Every text got at least two usable reads; 18 needed a third. A text took 7 seconds at the median and 28 at the 90th percentile.
- The four still wrong are three texts without a limit that are read as having one (Sentora pathUSD's "from Bitcoin wrappers to staked ETH", which the example rule stops from giving outside; two Stake DAO texts naming "Stake DAO LP token collaterals") and KPK's "Tier A markets only", which names no token Proviso knows.
- Across the 150 tracked vaults with no rule of the caller's, against the same database with the version 4 terms: Hold 2 to 3, Go ahead 3 to 4, No call 145 to 143. Gauntlet USDC RWA moves to Hold on cbBTC. sky.money USDT Savings and SharpByte AUSD mROX move to Go ahead. Sentora x Spark RLUSD moves from Go ahead to No call: its "starting with Bitcoin wrappers" is no longer read as a term. With the rule, the counts do not change.
- Re-judging every recorded result with its own stored terms changes no verdict.

Limits: one run of each text, on one day. The labels are the same 53 as above, by Proviso's builders. Agreed reads make a reading repeat more often; they don't make a wrong reading right when both reads make the same mistake. Texts not yet read under version 5 keep their version 4 terms, and the check says so.

## A second pass before any go ahead (11 Nov 2026)

The matcher reads a text's terms as alternatives and knows a short list of ban and condition words. An outside audit kept finding rules that slipped past any word list: "Only liquid staking tokens, and they must be staked ETH", "cbBTC is disallowed", "staked ETHPlus". Each gave a go ahead that the text does not support.

So before any go ahead, SERV is now asked one question about the reading the code is about to use, for the vault's text and for the caller's rule: would this reading accept collateral that the text does not allow? The reading is given as the code uses it (which terms are allowed, which are ruled out, and how terms combine). Reads are made one after another until two answers agree, four at most. Two "safe" clear the reading. Two doubts turn the go ahead into a no call that quotes the words the reading left out. A refusal, a failure, or a doubt that cannot show at least two words from the text is no answer. A hold is not passed through this check.

Measured on 51 cases: 18 readings written to be unsafe, 8 written to be sound, and the 25 tracked vault texts that would have had a go ahead on 11 Nov. Each was asked twice in each setting, with the prompt that ships.

| Setting | Unsafe readings (36 answers) | Sound readings (66 answers) | Median time |
|---|---|---|---|
| Live: Shadow Agent and prompt guard | 31 said unsafe, 0 said safe, 5 gave no answer | 59 said safe, 6 said unsafe, 1 gave no answer | about 5 s |
| Plain model | 32 said unsafe, 4 said safe | 57 said safe, 7 said unsafe, 2 gave no answer | about 2 s |

- The plain model's four "safe" answers were two cases, both times: a text that names a limit the reading had missed altogether ("exclusively against tokenized gold", and "Tokenized stocks are off limits"). With two agreeing answers, the plain model would have cleared both. The live setting cleared none.
- This is the one place in Proviso where the SERV features changed an outcome in our own measurement. It is one run of 18 unsafe cases that we wrote ourselves. Three earlier runs, made while the prompt's wording was still changing, gave 0, 0 and 1 "safe" answers of 36 for the live setting and 0, 1 and 2 for the plain model.
- The cost is some sound readings held back. Of the 25 real texts, 22 cleared in the run that used the product's own rule (two agreeing answers). Three became no call: Sentora x Spark RLUSD ("a collateral set reviewed by Sky governance", a limit Proviso cannot test), Wintermute USDC Prime ("exclusively blue-chip collateral") and Galaxy USDG RH Stock Tokens (the reading takes any Robinhood token, the text says stock tokens).

The cases, every raw answer and a scoring script are in `docs/serv-eval/second-pass/`: `node docs/serv-eval/second-pass/score.mjs`.

