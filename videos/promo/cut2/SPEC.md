# SPEC: Proviso promo, "The clock runs out"

Storyline A from STORYLINES.md, re-cut on 9 Nov 2026 after the first 60 s cut was rejected as flat (kept in `cut1/`). Every fact on screen is from the live record at https://proviso.timidan.xyz; nothing is invented.

GOAL: the viewer remembers "it had K3's queued collateral on record 2½ days before it took effect", feels one quiet stretch and one hit, and knows an agent can buy the same check for $0.02.

OUTPUT: HyperFrames, compositions at 1920 x 1080, 60 fps; master at 3840 x 2160, 60 fps, H.264 CRF <= 16; plus a 1920 x 1080 export for X.

TIME: 39.6 s x 60 fps = 2376 frames. Music only. 100 BPM: beat 0.6 s (36 frames), bar 2.4 s (144 frames). Every cut sits on a beat, every layout change on a bar or half bar.

TARGETS (measured on the render with the command in REVIEW.md): under 20% still samples before the end card (the rejected cut: 61%); a cut or ground change every 1.2-2.4 s between 2.4 s and 31.2 s; loudness with a real dip at 7.2-12.0 s and its largest jump at 12.0 s. Measured on the 10 Nov draft: 19% still, median 4.07, 17 cuts, the dip at about -45 dB against -23 dB before it and -15 dB after.

## Facts allowed on screen (verbatim)

- Vault: К3 cbMaxxxing USDC, Base (Cyrillic К, as the record has it). Its text on Morpho, quoted: "lending USDC to markets collateralized by CB-issued wrappers". Highlight only "CB-issued wrappers".
- Queued: AERO at 2 Nov 13:38 UTC, VVV at 2 Nov 13:51 UTC. Each cap: 5,000,000 USDC. Neither is a Coinbase wrapper.
- The wait: 3 days (72:00:00). Recorded as Outside at 2 Nov 23:18 UTC with 62 h 33 m left (62:33:00).
- Took effect: seen 5 Nov 14:36 UTC, lent 0 USDC. "A queued cap is permission to lend, not an allocation." appears once, in the low.
- Check steps (VVV check page): Read the vault's text and queue · Code; Pulled out the terms: 1 term · gpt-5.4-mini · SERV, "CB-issued wrappers — issuer: CB"; Checked exact quotes: 1 accepted; 0 dropped · Code; Compared VVV: token does not match any quoted term · Code.
- Kite's job (kBTC check, 5 Nov): Read kBTC's CoinGecko categories · Paid $0.005 through Kite Passport · Base tx 0xc61b9d5e…d20230.
- Record: check cef46241066c, previous hash 5ca2144b216e; head in Bitcoin block 974419, mined 3 Nov 17:54 UTC.
- Scale: "151 vaults", "every 15 minutes" (the live home page, 9 Nov). Wall rows are real rows from /history, read 9 Nov 21:55 UTC.
- Payoff: "On record 2½ days earlier" (23:18 on 2 Nov to 14:36 on 5 Nov is 63 h 18 m).
- Ways in: t.me/proviso_alerts (real screenshot); the wallet page "Your vaults"; `claude mcp add --transport http proviso https://proviso.timidan.xyz/mcp`; "Agents pay $0.02 a check on OpenServ's x402 Agent Market".
- Never on screen: "risk", "violation", "rug", "scam", anything accusing K3, a number not listed here, a wallet address in full.

## LOOK

- **Grounds, alternating on the cuts:** engraving paper `#F6ECDF` (the site's own banknote engraving, `assets/scene-engraving-4k.webp`, never redrawn or recoloured), plum `#483450` (the site's --sky), and the site's page white `#FAF8FB` for product rows.
- **Ink:** `#211E24` on paper and white; `#FFF8FF` on plum, `#E2D5E8` for secondary lines on plum.
- **One accent, the carrier:** the highlighter, `#EAD9EE` on paper and `#F3CEFF` on plum, a flat stroke with a ragged end that draws left to right. Only on: "CB-issued wrappers", "Coinbase wrapper", "Took effect", "on record", the actor word of each proof title, the Outside verdict, block 974419, "2½ days", the end card band. Outside red `#AD342B` only on the word "outside".
- **Type:** IBM Plex Sans 500, tracking -2%. Hero lines 118-270 px and 60-90% of the frame width; titles 76-96 px; secondary 36-58 px. IBM Plex Mono 400 only for times, hashes, amounts and the counter (220 px in the low). Nothing read is under 28 px.
- **Product UI:** rows rebuilt from the live pages' markup and `web/app.css`, at 2.6-3x. Token logos are the site's own files (`web/media/tokens/`).
- **Light and depth:** none added. No shadows, glow, gradients, grain or vignette.

## OBJECTS

- The sentence: the vault's own words, the clause as the hero line.
- The coins: the site's AERO and VVV logo files, 340 px.
- The clock: the engraving's tower, framed at 2.4x on the right; the counter `HH:MM:SS` in Plex Mono 220 px set straight on the engraved sky.
- The slip: the queued change as one paper label (1 px ink rule, 4 px radius): VVV logo, "VVV", "cap 5,000,000 USDC", "can take effect 5 Nov 13:51 UTC". It travels through the proof.
- The record: the history row and the two hashes as the site prints them; the Bitcoin block as a ruled square with its height.
- The wall: three columns of real history rows.

## MOTION

- Hits and arrivals: `expo.out`, 12-30 frames. Camera and floods: `power2.inOut`. Exits and zoom-throughs: `power3.in`, 12-18 frames. Counters: `power2.in` running down, `power3.out` spinning back.
- Titles land and stay dead still; motion moves to the next object or the world behind.
- Fast moves carry blur on their own ease (6-14 px).
- One shake, at the impact only: 14 px, 0.4 s, decaying.
- Springs: none.

## SHOTS (film time)

1. **0.0-2.4 Hook, engraving.** Frame 0: the wide engraving, the quote already set in the sky: line 58 px, hero "CB-issued wrappers" 128 px, kicker "К3 cbMaxxxing USDC · Base · its text on Morpho". 0.5 s the highlighter draws on the clause (paper sound). 1.25 s the frame punches in 1.42x on the clause (0.45 s) and holds. Cut.
2. **2.4-3.6 AERO, plum.** "Its curator queued"; the AERO coin rolls in; "AERO" 230 px; the cap counts up to "5,000,000 USDC cap"; "queued 2 Nov 13:38 UTC". Cut.
3. **3.6-4.8 VVV, paper.** The same layout, ground flipped: VVV coin, "VVV", the count, "queued 2 Nov 13:51 UTC". Cut.
4. **4.8-7.2 The turn of the screw, plum.** Both coins carry in small; "Neither is a / Coinbase wrapper" 180 px; the highlighter draws on "Coinbase wrapper". Cut on the bar as the music drops out.
5. **7.2-11.4 The low, engraving.** The clock tower at 2.4x, the camera drifting up without stopping. "Morpho makes it wait 3 days" word by word; the counter runs 72:00:00 down, slow then fast; the permission line sets under it at 8.4 s. Music: only the track's sparse opening pulse.
6. **11.4-12.0 Hold.** Counter stops dead at 00:00:00, camera stops, pulse stops. 0.25 s of silence, then a 0.35 s reverse swell.
7. **12.0-13.8 Impact, plum.** Hard cut, the music's drop and one impact. "Took effect" 300 px slams (scale 1.18 to 1, 0.3 s) with the one shake; the highlighter draws slowly; "Seen 5 Nov 14:36 UTC · Lent 0 USDC".
8. **13.8-16.8 Rewind, engraving.** The plum whips up; the camera retraces its drift; the counter spins back to 62:33:00, then runs on second by second while the camera drifts again. "Proviso had it on record", highlighter on "on record"; "Recorded 2 Nov 23:18 UTC". Zoom through "on record".
9. **16.8-26.4 Proof: one track of seven panels, light and plum in turn.** The camera whips to the next panel on every beat (0.44 s, centred on the beat, 14 px blur); nothing drifts between whips. The slip rides with the camera from panel 1 to panel 4; the record row rides from panel 6 to panel 7.
   - 16.8 white: "Code reads the queue"; the slip arrives.
   - 18.0 plum: "SERV pulls out the terms"; the clause is marked in the vault's text and lifts out as the term, "— issuer: CB", "1 term · gpt-5.4-mini".
   - 19.2 white: "Code checks every quote"; the same text and term; the rest of the sentence steps back, the term's quote is laid over the vault's words, both are ruled; "1 accepted; 0 dropped".
   - 20.4 plum, 2.4 s: "VVV is outside / the stated text" 196 px, "outside" red on the highlighter; the clause quoted under it; "К3 cbMaxxxing USDC · recorded 2 Nov 23:18 UTC".
   - 22.8 white: "Kite buys the token's facts"; the kBTC row, "$0.005 paid through Kite Passport", the transaction.
   - 24.0 plum: "Code records the result"; the record row, the previous hash, the link drawn, this check's hash dropped in.
   - 25.2 paper: "Bitcoin anchors the record"; the chain runs on into block 974419, highlighter on the height.
10. **26.4-28.8 The wall, plum.** Three columns of real record rows run past; "151 vaults" counts up and stays still, "every 15 minutes" under it.
11. **28.8-31.2 Payoff, engraving wide.** The K3 row carries out of the wall onto paper; "On record 2½ days earlier" 118 px, highlighter on "2½ days" (paper sound).
12. **31.2-34.8 Three ways in, plum, three beats of 1.2 s.** One card that morphs: "Get it in Telegram" (the real group, pushed in on the post from the record), "Paste your wallet" (Your vaults, pushed in on the vault's terms), "Or let your agent ask" (the `claude mcp add` line, typed) with "Agents pay $0.02 a check" under it.
13. **34.8-39.6 End card, plum.** The highlighter band carries the P mark in; "Proviso" wipes in; "Agents pay $0.02 a check on OpenServ's x402 Agent Market"; proviso.timidan.xyz; the OpenServ and Kite logos. All landed by 37.5, held to the end.

## SOUND

- One track, cut in three so its own shape plays the arc (HeyGen 0bfa4630, 100 BPM, bars at 0.015 + 2.4 n in the file):
  - 0.0-7.2 s: file 19.215 (the mid section).
  - 7.2-11.4 s: file 2.415 (the sparse opening pulse), cut dead at 11.4.
  - 12.0-39.6 s: file 38.415 (the track's own drop), eased down under the last ways-in beat, faded over the last 1.2 s.
- Effects: paper on the first highlight and on "2½ days"; one reverse swell (`assets/sfx/riser.mp3`, the first 0.42 s of the impact reversed) into one impact at 12.0. Nothing else.
- Levels: true peak <= -1 dBTP, mix -16 to -14 LUFS, measured on the render.

## BANNED

- The skill's list: dark void, glow, particles, gradients, glass, the cream-paper-serif-mono-caps-pill look, everything centred, everything fading and sliding up, text moving while read, corner labels, three cards in a row, KPI grids, a title over a dimmed screenshot, the docked logo.
- From the rejected cut: a camera move longer than 5 s with no cut; a shot whose only motion is one row appearing; small rows on a mostly empty page; a flat loudness curve.
- This film: all-caps or small-caps labels; glowing or pulsing dots; any UI not on the live site; a fake alert shown as received; a wallet address in full; the sponsors' logos before the end card; the engraving redrawn or recoloured.

## QA (frames and what each must show)

- 0.0: engraving, the quote readable, not black, not a logo. 1.0: clause highlighted. 2.2: punched in, hero 60-90% of the width.
- 3.0, 4.2: coin, name, "5,000,000 USDC cap", the queue time. 6.4: "Neither is a Coinbase wrapper" highlighted.
- 9.0: counter mid-run, title and permission line readable. 11.7: 00:00:00, nothing moving.
- 13.2: "Took effect" highlighted. 15.0: 62:33:00, "Proviso had it on record".
- 17.6, 18.8, 20.0: each proof step with its actor word. 22.2: verdict with the quoted clause. 23.6, 24.8, 26.2: Kite, record, Bitcoin block 974419.
- 2.4, 3.6, 18.0, 19.2, 24.0, 31.2: no cut frame is empty.
- 27.8: wall with "151 vaults / every 15 minutes". 30.4: payoff line and the K3 row.
- 32.0, 33.2, 34.4: Telegram, wallet page, the MCP line. 38.6: end card complete.
- Lasseter's twelve principles: one line each in REVIEW.md.
