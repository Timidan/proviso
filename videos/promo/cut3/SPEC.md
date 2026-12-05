# SPEC: Proviso promo, cut 3, "Who reads the queue?"

Written 10 Nov 2026. Cut 1 (60 s, one camera move) and cut 2 (39.6 s, "The clock runs out") were both rejected; they are kept in `cut1/` and `cut2/`. The owner's notes on cut 2: it does not explain Proviso, it should be easy to understand and more interesting, the music is flat, show the product in use, and give SERV Reasoning and the Kite payment their own highlighted sequences with real usage.

GOAL: a stranger can say what Proviso does after one viewing: "a vault says what it lends against; its curator can queue something else; Proviso reads the queue, compares it with the vault's own words and answers Hold, No call or Go ahead."

OUTPUT: HyperFrames, 1920 x 1080 compositions, 60 fps; master at 3840 x 2160, 60 fps, H.264 CRF <= 16; a 1080p export for X.

TIME: 54.375 s (re-cut; was 60.0). Music at 128 BPM: beat 0.46875 s, bar 1.875 s, 29 bars. Every scene starts on a bar.

## Words

Text only, no voice. One caption line at a time, top left, 84 px, plain words, one idea each. One word for one thing:

| Word | Means | Not used |
|---|---|---|
| its own words | the text the vault publishes | stated text, its text on Morpho |
| curator | the firm that runs the vault | manager |
| queue | where a change waits before it takes effect | pending, timelock |
| lends against | the collateral | collateral, cap |
| Hold, No call, Go ahead | the answer | verdict, result |
| on record | written to the hash-linked history | logged |
| a check | one paid answer | (as a verb: "compares") |

The real replies and pages keep their own wording ("GO AHEAD: everything queued and lent is within the stated text."). The line "A queued cap is permission to lend, not an allocation." appears in the live page, the agent's reply and the Telegram post.

## Facts on screen (all from the live site, the README or `docs/`)

- К3 cbMaxxxing USDC, Base, curator K3 Capital. Its text: "...lending USDC to markets collateralized by CB-issued wrappers...". Term: "CB-issued wrappers — issuer: CB".
- AERO added to the queue 2 Nov 13:38 UTC, VVV 2 Nov 13:51 UTC. The wait: 3 days. Recorded as Outside 2 Nov 23:18 UTC with 62:33:00 left. Took effect, seen 5 Nov 14:36 UTC. "On record 2½ days earlier."
- 151 vaults, every 15 minutes (home page).
- SERV Reasoning: `gpt-6-luna-serv-kronos`, Shadow Agent, prompt guard; 169 extractions and 149,046 tokens in production; the same answer on both of two runs 83% of the time, against 61% without SERV features (`docs/serv-evidence.md`).
- Kite Passport (used only when a vault's words name an asset class; К3 names an issuer and needs none): the watcher buys a token's CoinGecko categories from x402atlas, a seller in Kite's catalog, once per token, $0.005 each; kBTC on 5 Nov, Base tx 0xc61b9d5e…d20230; 38 purchases, $0.19 in all, settled on Base; session capped at $2.
- Record: check cef46241066c; Bitcoin block 974419, mined 3 Nov 17:54 UTC.
- Live answers from the service's free agent route on 9 Nov 23:14 UTC: К3, Go ahead, 8 tokens lent against, all within (cbBTC, cbETH, cbLTC, cbZEC, cbADA, cbXRP, cbDOGE, cbHYPE); Steakhouse High Yield USDC Edition, No call. The Hold is from the 2 Nov record and says so.
- Price: $0.02 a check on OpenServ's x402 Agent Market; a paid call on 9 Nov answered in 40 s, Base tx 0x645d1d55…f91f.
- Never: "risk", "violation", "scam", anything accusing K3, a wallet address in full, a number not listed here.

## LOOK

Unchanged from cut 2: plum `#483450`, engraving paper `#F6ECDF`, page white `#FAF8FB`, ink `#211E24`; one highlighter (`#EAD9EE` on light, `#F3CEFF` on dark); IBM Plex Sans 500 and IBM Plex Mono; no glow, gradients, shadows or all-caps. New in this cut:

- **Real pages.** The vault page, the home page's search card and the live check are built from the live pages' own markup and `web/app.css`, so they stay sharp at 4K. A large cursor comes in from off screen; each click causes the next thing.
- **Sponsor logos.** Wherever the film names SERV or Kite, the line starts with the sponsor's own logo file (`assets/openserv-white.svg`, `assets/kite.svg`, the ones the live site uses): the two sequence titles, the two price lines and the end card.
- **Spotlight.** A flat disc of lighter ground, 760 px, that moves to whatever is being shown. Only in the SERV Reasoning and Kite Passport sequences, with the sponsor's own logo top right. SERV sits on the site's code-panel ground `#1D1622`, Kite on plum.

## SHOTS (bars of 1.875 s; re-cut 10 Nov, outcome first)

Re-cut after comparing with eight DeFi launch films (REVIEW.md): the answer comes first, captions are six words or fewer, screens are cropped to one panel, and the ending is the mark and one address. Total 54.375 s, 29 bars. The draft is `renders/v4-draft.mp4`; the 60 s order is `renders/v3-draft.mp4`.

| Bars | Time | Caption | What you see |
|---|---|---|---|
| 0-1 | 0.0-3.75 | "Proviso checks that your vaults do what they say." | The sentence, a line a beat, over the drifting engraved town. |
| 2-3 | 3.75-7.5 | "This vault says: Coinbase wrappers." then "Its curator queued AERO and VVV." | The vault page cropped to its stated text; the two tokens land on it. |
| 4-5 | 7.5-11.25 | "Each change waits 3 days." | Three stages; AERO and VVV, each "cap 5,000,000 USDC", cross into the wait; the counter starts and glides to the clock. |
| 6-7 | 11.25-15.0 | "That is your time to leave." then "Proviso read it. Its answer:" | The clock tower, the counter running down. |
| 8 | 15.0-16.875 | "Hold." with "Do not deposit yet." | On the music's first drop. "AERO and VVV: not Coinbase wrappers." "From the record · 2 Nov 23:18 UTC". |
| 9-10 | 16.875-20.625 | "On record first. Then it took effect." | "Hold." becomes the first date; the camera travels 2 Nov, 3 Nov (Bitcoin block 974419), 5 Nov, then pulls back to "2½ days". |
| 11-12 | 20.625-24.375 | [OpenServ logo] "SERV Reasoning finds the terms." | The clause lifts out as the term; then 61% to 83%, 169 extractions, 149,046 tokens. |
| 13-14 | 24.375-28.125 | [Kite logo] "Kite Passport pays for the facts." | The kBTC purchase and the comparison that used it; then 38 purchases, $0.19, $2 limit. |
| 15 | 28.125-30.0 | "Code compares each token." | AERO: Outside. VVV: Outside. Over the music's break. |
| 16-17 | 30.0-33.75 | "Proviso reads the queue." then "151 vaults, every 15 minutes" | The name on the second drop; real record rows run past. |
| 18-20 | 33.75-39.375 | "Check a Morpho vault yourself." then "The steps run while you watch." then "9 Nov: 8 tokens, all within." | The live check, cropped on the button from the start; five steps; eight tokens. |
| 21 | 39.375-41.25 | "Get an alert in Telegram." | The real group. |
| 22-23 | 41.25-45.0 | "Or let your agent ask." | The `claude mcp add` line in the terminal bar; the question typed; the service's reply. |
| 24 | 45.0-46.875 | "Three answers:" | Hold, No call, Go ahead, each with its meaning and a real case. |
| 25-26 | 46.875-50.625 | "$0.02 a check" | The two payer lines, each led by its sponsor's logo. |
| 27-28 | 50.625-54.375 | End card | The mark, the name, proviso.timidan.xyz, the two sponsor logos. |

Music for this order: file bars 0-22 straight (film 0-43.125 s), bars 19-22 again (43.125-50.625 s), then the end hit and tail.

## HOW IT MOVES (added 10 Nov, after "it looks like slides")

- Captions arrive a word every third of a beat; no caption appears whole except the first of a shot entered by a click.
- Every shot is entered through something already on screen: the opening's marked phrase, the rolling tokens, the counter, "Hold." becoming the first date, a cursor click.
- Every hold has one thing still moving: the drifting town, the counter, the spotlight, the camera along the dates, a push-in.
- Actions have a sound: tokens landing, whips, clicks, typing.

## SOUND

- Track: HeyGen 39a872d9 ("high-energy driving tech beat, punchy bass drops"), 128 BPM, chosen over two others by measurement: its bass below 120 Hz sits at about -15 dB in the drops, against about -42 dB in the part of the old track cut 2 opened on. File bars at 0.005 + 1.875 n: intro 0-7, drop 8-14, break 15, drop 16-22, end hit 23.
- The film plays file bars 0-22 straight through (film 0-43.125 s), repeats bars 17-22 (43.125-54.375 s), then the end hit and its tail. So the name lands on the first drop, "Hold." on the second, and the mark on the end hit.
- Effects: paper on the opening highlight and on "2½ days"; the old impact, low, under "Hold."; and from HyperFrames' bundled library a pop on each token landing (6.0, 6.5 s), a whoosh on three whips (18.7, 22.4, 26.2 s), a click on each cursor click (37.3, 38.4 s) and typing under the agent's question (45.2 s).
- Levels on the draft: -15.1 LUFS integrated, true peak -1.0 dBTP.

## BANNED

The skill's list, plus: insider words in captions (cap, stated text, allocation, verdict); a caption of more than eight words; two ideas in one caption; a made-up screen or number; the sponsors shown only as a logo.

## QA

- 0.0 the vault page and caption; 3.4 "Coinbase wrappers" marked; 6.5 both slips and the counter; 7.45 against 7.55 the counter in the same place.
- 15.9 "Proviso reads the queue."; 20.2 the term lifted; 22.0 three SERV numbers; 24.3 payment and facts; 26.0 three Kite numbers.
- 27.4 two Outside results; 30.6 "Hold." red on the highlighter; 33.6 block 974419; 36.9 payoff.
- 38.6 cursor on the К3 chip; 40.9 "Reading Morpho."; 44.4 five steps; 46.5 eight tokens.
- 51.6 three answers; 53.6 price; 59.5 end card complete.
