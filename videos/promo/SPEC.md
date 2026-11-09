# SPEC: Proviso promo, "The three-day window"

Picked from STORYLINES.md (A) on 9 Nov 2026. Every fact on screen is from the live record at https://proviso.timidan.xyz; nothing is invented.

GOAL: the viewer remembers "it caught K3's curator queuing collateral its own vault text rules out, 62 hours before it could take effect", and knows they can get that by Telegram, by pasting a wallet, or from an agent that pays $0.02 a check.

OUTPUT: HyperFrames, compositions at 1920 x 1080, 60 fps; delivery master rendered at device scale 2 = 3840 x 2160, 60 fps, H.264 CRF <= 16; plus a 1920 x 1080 export for X (under 2:20, under 512 MB). Check the master with ffprobe before calling it done.

TIME: 60.0 s x 60 fps = 3600 frames. Music only, no voiceover. Shot boundaries below are targets; snap every cut and the payoff to the chosen track's bar lines (`npx hyperframes beats`), moving a boundary by at most 0.6 s.

## Facts allowed on screen (verbatim)

- Vault: К3 cbMaxxxing USDC, Base. Curator: K3 Capital. (The first letter is a Cyrillic К; render it as the record has it.)
- Its text on Morpho: "The vault aims to maximize depositors returns by lending USDC to markets collateralized by CB-issued wrappers. Allocations follow borrow demand with supply caps limiting exposure to any single market." Highlight only "CB-issued wrappers".
- Queued: VVV at 2 Nov 13:51 UTC (tx 0x77615519…7afcb), AERO at 2 Nov 13:38 UTC (tx 0x7177365f…34c9). Each cap: 5,000,000 USDC. Neither is a Coinbase wrapper.
- The wait: 3 days. VVV could take effect 5 Nov 13:51 UTC.
- Proviso recorded both as Outside at 2 Nov 23:18 UTC, with 62 h 33 m of VVV's wait left. Show "62 hours" in titles, "62:33:00" on the counter.
- Record head of 3 Nov 17:38 UTC is in Bitcoin block 974419, mined 3 Nov 17:54 UTC.
- Took effect: seen 5 Nov 14:36 UTC; lent against it at that moment: 0 USDC. Always pair with "A queued cap is permission to lend, not an allocation." once.
- How it was decided (VVV check page): Read the vault's text and queue · Code; Pinned the text (sha256 21298ed2cd09…) · Code; Pulled out the terms: 1 term · gpt-5.4-mini · SERV; Checked exact quotes: 1 accepted, 0 dropped · Code; Identified the token by chain and address · Code; Compared VVV: token does not match any quoted term · Code.
- Kite's job (kBTC check page, 5 Nov): "Read kBTC's CoinGecko categories · bought through Kite Passport · Base tx 0xc61b9d5e…d20230" · Kite.
- Ways to use it: Telegram group t.me/proviso_alerts; paste a wallet at proviso.timidan.xyz (wallet page "Your vaults"); `claude mcp add --transport http proviso https://proviso.timidan.xyz/mcp`; "Agents pay $0.02 a check, USDC on Base over x402".
- Never on screen: "risk", "violation", "rug", "scam", accusing K3, any number not listed here, any wallet address in full.

## LOOK

- **Medium: the site's own banknote engraving.** The home stage is `web/media/scene-engraving-4k.webp` (3840 x 2560): engraved hatching on warm paper, the bank's vault door, the clock tower, the bridge with token banners (USDC, EURC, vbETH, vbUSDT, cbBTC, weETH, AERO, VVV). Measured positions on the 1920-wide copy: vault door centre (495, 1050), clock face centre (975, 700), AERO banner (1545, 1010), VVV banner (1825, 1000). Never redraw, recolour or warp the engraving; the camera moves over it.
- **Ground:** the engraving paper (sample it from the image, near #F1E6D8) and the hero plum `#483450` (the site's --sky) for the product world. No black, no navy, no gradient other than the site's own plum-to-paper fade.
- **Ink:** `#211E24` on paper; `#FFF8FF` on plum.
- **One accent, the carrier:** the site's highlighter lavender `#EAD9EE` (fill) with `#F3CEFF` on plum. It is a flat marker stroke with a slightly ragged edge, 0.9 x the cap height tall, and it appears only on: the clause "CB-issued wrappers", the Outside verdict, the 62-hour line, the timeline step that took effect, and the end card sweep. Outside red `#AD342B` only on the word "Outside".
- **Type:** display IBM Plex Sans 500, 64-96 px, tracking -2%; body IBM Plex Sans 400, 30-36 px; IBM Plex Mono 400 only for times, hashes, amounts and the counter, 26-34 px. IBM Plex Sans is not bundled: download its woff2 into `assets/fonts/` with @font-face; Plex Mono is bundled. Every read line >= 28 px at 1080.
- **Product UI:** rebuild each piece from the live page's own markup and `web/app.css` (copy the HTML fragment, real data, real labels), shown at 1.6-2x its web size, never as a small window and never tilted. Address-like strings shortened as the site shortens them.
- **Light and depth:** none added. No shadows beyond the site's own, no vignette, grain 0 % (the engraving carries texture).

## OBJECTS

- The vault door: the engraving's own door; reads as the vault.
- The clock: the engraving's clock tower face. Over its face, two engraved-style hands (ink #3A2F33, stroke widths matching the engraving's line weight at that zoom, 2-3 px at 1080) that sweep; under the tower, a Plex Mono counter `HH:MM:SS` on a paper label with a 1 px ink rule.
- Banners: the engraving's AERO and VVV cloths; their tags are paper labels (1 px ink rule, 4 px radius, no pill, no shadow) pinned to the banner with a 1 px ink line.
- The record: the history row and the Bitcoin line rendered as the site renders them.
- The phone (Telegram beat): the person's own screenshot of t.me/proviso_alerts; if not supplied, a labelled placeholder "Screenshot: Telegram, t.me/proviso_alerts".

## MOTION

- Camera (moves over the engraving, push/pan/tilt): `power2.inOut`, 42-54 frames per move, 15-20 px horizontal motion blur at peak on pans; hold still after landing. One continuous take from 0 s to 21 s and from 36 s to 44 s: no cuts inside those spans.
- Enter (titles, labels, rows): `expo.out`, 24-30 frames, per-line, never per-letter fade; secondary elements start 6-12 frames after the hero and travel 50-70 % as far.
- Exit: `power3.in`, 14-18 frames, one motion.
- Highlighter: draws left to right as a stroke (clip-path or scaleX from the left), 22-28 frames, `power3.out`; never fades in.
- Counter: digits change by the clock (linear time), the hands rotate linearly; the run from 62:33:00 to 00:00:00 takes 120 frames with an `expo.in` on the time value, then holds.
- Stagger between proof rows: one row per 1.5-2.5 s, never all at once.
- Springs: none.

## SHOTS

1. **0:00.0-0:04.5 Hook.** Frame 0: the engraving at 1.25 x, vault door left of centre, first line of the sentence already set (frame 0 is the thumbnail). Camera pushes to 2.1 x on the door (whole shot). The vault's sentence sets line by line over the paper sky in Plex Sans 52 px; at 2.4 s the highlighter draws across "CB-issued wrappers". Kicker in Plex Mono 28 px under it: "К3 cbMaxxxing USDC · Base · its text on Morpho". Sound: bed enters on its strongest bar; one soft paper sound on the highlight. Hand-off: the highlighter strip stays on screen as the carrier.
2. **0:04.5-0:10.5 The queue.** Camera pans right along the bridge (48 frames) to frame the AERO and VVV banners at 2.4 x. Tags pin on, 12 frames apart: "AERO · 5,000,000 USDC cap queued · 2 Nov 13:38 UTC", "VVV · 5,000,000 USDC cap queued · 2 Nov 13:51 UTC". Title (Plex Sans 72 px): "Its curator queued AERO and VVV", then replaced by "Neither is a Coinbase wrapper", with the carrier highlighter sliding under "Coinbase wrapper". Hand-off: camera begins its tilt.
3. **0:10.5-0:16.5 The wait.** Camera tilts up the tower and pushes to the clock face at 3 x (54 frames). Counter label appears reading 72:00:00 and runs fast to 62:33:00 (90 frames); title: "Morpho makes it wait 3 days". At 62:33:00 a paper stamp lands beside the counter: "Proviso recorded it · 2 Nov 23:18 UTC" and the highlighter marks "62 hours left". Hand-off: camera pulls back.
4. **0:16.5-0:21.0 Reveal.** Continuous pull-back from the clock to the full engraving, which lands as Proviso's real home page hero: plum sky, nav, the real headline "Check a Morpho vault's queue against its own words", the search card with its real "Outside · VVV in К3 cbMaxxxing USDC" line. Hold 1.2 s on the headline. Sound: the bed opens up here.
5. **0:21.0-0:36.0 Proof (cut, product world).** Zoom through the search card's Outside line into the real VVV check page, rebuilt at 1.8 x. One step per beat, each its row from the page with its "Done by" label: Code reads the queue → SERV pulls out the terms (the term "CB-issued wrappers — issuer: Coinbase" appears under it) → Code checks the quote word for word → "VVV is outside the stated text of К3 cbMaxxxing USDC" lands as the page headline, "Outside" in red → Kite's job, one beat on the kBTC row: "When a text names an asset class, Kite Passport buys the token's facts" → the record row (hash cef46241066c) links to the previous entry → "In Bitcoin block 974419 · 3 Nov 17:54 UTC" with the highlighter. Short titles over each beat, at most 6 words: "Code reads the queue", "SERV pulls out the terms", "Code checks every quote", "Kite pays for token facts", "Recorded, hash-linked", "Anchored in Bitcoin".
6. **0:36.0-0:44.0 Payoff (back to the engraving).** Zoom through the Bitcoin line into the clock face. Counter runs 62:33:00 → 00:00:00 in 120 frames, hands spinning; at zero it stops dead (sound: the bed drops for 6 frames, one low impact). Stamp: "5 Nov 13:51 UTC · could take effect", then "Took effect · seen 5 Nov 14:36 UTC". The biggest frame of the film: title in Plex Sans 96 px, two lines, "On record 62 hours / before it could take effect", the highlighter under "62 hours". Fine print once, Plex Sans 28 px: "A queued cap is permission to lend, not an allocation."
7. **0:44.0-0:53.0 Claim: three ways to know in time.** One beat each (3 s), each entered through an object of the last: the Telegram post ("Get it in Telegram", t.me/proviso_alerts) → the wallet page "Your vaults" with a vault, its clause and a countdown ("Paste your wallet") → the API page's Claude Code tab with the `claude mcp add` line and "Agents pay $0.02 a check · USDC on Base over x402" ("Or let your agent ask").
8. **0:53.0-1:00.0 End card.** On plum: the highlighter sweeps left to right and carries the P mark (the site's logo square, #151316 with a white P) to centre at 18 % of frame width; "Proviso" wipes in beside it; under it in Plex Mono 34 px "proviso.timidan.xyz"; under that, small, the real OpenServ (SERV Reasoning) and Kite logos from `web/media/`. Everything lands by 0:57.0 and holds to 1:00.0. Music ends on a bar line with a short fade.

## SOUND

- Bed: a measured, building score around 90-110 BPM, restrained and premium, with a low pulse; entering on a strong bar at 0:00 and opening up at the reveal (0:16.5-0:21). Search the HeyGen catalog (free on the person's plan) by feel and tempo; read a few results before keeping one.
- A clock-like tick under shots 3 and 6 only if the track doesn't already carry a pulse; it stops dead at the payoff.
- Effects, each with a cause on screen, 3-6 dB over the bed, peak one frame after the picture: soft paper on the first highlight; one low impact at the counter's zero; nothing else.
- Levels: true peak <= -1 dBTP, mix -16 to -14 LUFS; measure with `npx hyperframes audio`.

## BANNED

- Everything in the skill's BANNED list: dark void, glow, particles, purple/blue gradients, glass, the cream-paper-serif-italic-mono-caps-pill look, everything centred, everything fading and sliding up, text moving while read, corner labels and brackets, three cards in a row, KPI grids, a title over a dimmed screenshot, the logo docked in a corner.
- This film: a mock dashboard or any UI not on the live site; a fake Telegram alert presented as received for K3 (the K3 alert was never sent; show only the real channel); a wallet address in full; per-letter fades; a typing-into-a-prompt opener; the engraving redrawn, recoloured or with new objects added beyond the clock hands, the counter label and the tags; the sponsors' logos before the end card.

## QA (frames to snapshot and what each must show)

- 0:00.0: engraving, vault door, first line of the sentence readable; not black, not a logo.
- 0:03.0: "CB-issued wrappers" fully highlighted; the whole sentence readable at >= 28 px.
- 0:08.0: AERO and VVV tags readable, times correct.
- 0:15.5: counter at 62:33:00, stamp "Proviso recorded it · 2 Nov 23:18 UTC".
- 0:20.0: the real home page hero, headline readable, nothing invented.
- 0:24.0, 0:27.0, 0:30.0, 0:33.0, 0:35.5: each proof step with its "Done by" label; SERV, Kite and Code each visible on their own row.
- 0:40.0: counter at 00:00:00 and "Took effect · seen 5 Nov 14:36 UTC".
- 0:42.5: the 96 px payoff title and the permission line.
- 0:46.0, 0:49.0, 0:52.0: Telegram, wallet page, MCP line with "$0.02 a check".
- 0:58.0: end card complete, mark centred, URL readable.
- Animation review per Lasseter's 12 principles (squash and stretch, anticipation, staging, straight ahead and pose to pose, follow-through and overlap, slow in and slow out, arcs, secondary action, timing, exaggeration, solid drawing, appeal): one line per principle in REVIEW.md on how this film meets or deliberately skips it.

## BUILD NOTES (10 Nov, changes made while building; the brief above is otherwise followed)

- Music: HeyGen catalog 0bfa4630ecda4bf79874e858869ed93e ("understated electronic pulse, 100 BPM"), 100.0 BPM, high confidence, used from file 19.215 s (a section start, an 8-bar block) so the film's 0:00 is a bar line and the full-energy section lands at film 19.21 s, inside the reveal. Bar = 2.401 s. Bars used: 0, 4.802, 7.203, 9.604, 16.807, 21.609, 28.812, 36.015, 38.416, 40.817, 43.218, 50.421, 52.822, 60.0.
- Cuts snapped to bars: proof starts 21.609 (was 21.0, +0.6), payoff 36.015 (was 36.0), claim 43.218 (was 44.0, -0.78: the nearest bars were 43.218 and 45.619, so this is 0.18 s past the 0.6 s limit), end card 52.822 (was 53.0). Camera moves start on bars: pan 4.802, tilt 9.604, pull-back 16.807. Counter hits zero at 38.416 (a bar), 120 frames after 36.416.
- Claim beats are 3.6 / 3.6 / 2.4 s (46.818 and 50.421 are half-bar and bar lines) instead of 3 / 3 / 3.
- Proof beat starts: 21.609, 24.010, 26.411, 28.812, 31.213, 33.614, 34.815 (the last two are 1.2 s half-bars).
- Real data where the brief and the live site differ: the SERV term reads "CB-issued wrappers — issuer: CB" (live vault page), not "issuer: Coinbase". Wallet page shows "Can take effect" with "No call" (its only queued change is already past, so there is no live countdown to show); holdings and amounts on that page are left out (not on the allowed list); "Read overdue" lines are left out everywhere.
- Counter label is Plex Mono 88 px (brief range 26-34 px) because it is the hero of two shots.
- Text sits on paper strips (1 px ink rule, 4 px radius) so it stays readable over the engraving.
- Not built: the highlighter physically travelling from the sentence to the shot 2 title (each phrase draws its own stroke of the same colour); a clock tick (the track already carries a pulse).
- Telegram: assets/telegram.png is a labelled placeholder; replace the file (any size up to 1000 x 790 shows whole).

- Rev 2: opening camera starts at 1.6x; overlay clock hands removed; proof is one stacked page with dimmed earlier rows; end-card band is a full-width stroke; stamps 48 px beside the counter.
