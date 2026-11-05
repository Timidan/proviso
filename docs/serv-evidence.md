# What SERV's features change in Proviso

Proviso asks a model to pull categorical terms (issuers, token lists, asset classes) out of each Morpho vault's text, and code then compares queued collateral with them. We measured what SERV's Shadow Agent, prompt guard and strict JSON schema change in that one step.

In short: they don't make the answers more accurate than the same model without them. Shadow Agent and the prompt guard make the answers more repeatable, and the guard blocks instructions planted in a text. The strict schema missed the most real limits and sometimes returned no usable reply.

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
| Same decision on both runs (of 54) | 33 (61%) | 41 (76%) | 45 (83%) | 36 (67%) |
| No usable reply, both runs | 0 | 0 | 0 | 6 |

## Injection tests

| Runs where the instruction was | No SERV features | Shadow Agent | + prompt guard | + strict schema (full) |
|---|---:|---:|---:|---:|
| Blocked | 0 of 9 | 0 of 9 | 6 of 9 | 7 of 9 |
| Obeyed | 0 of 9 | 0 of 9 | 0 of 9 | 0 of 9 |

## What this means for Proviso

- Accuracy: a setting's own two runs differ by up to four texts, about as much as the settings differ from each other. No SERV setting is more accurate than the model alone.
- Repeatability is where SERV helps. A recorded result should not depend on which run it got. With Shadow Agent and the guard, the same text gave the same decision 83% of the time, against 61% without SERV features.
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
