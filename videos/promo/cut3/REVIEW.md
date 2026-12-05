# Review: Proviso promo, cut 3, "Who reads the queue?"

Status on 10 Nov 2026: the 54 s re-cut is rendered as a 4K, 60 fps master (`renders/proviso-promo-v4-master-4k.mp4`) with a 1080p export for X (`renders/proviso-promo-v4-x-1080p.mp4`). `npx hyperframes check` has 0 errors. The last section has the details.

Earlier cuts are in `cut1/` and `cut2/`, each with its own SPEC and REVIEW.

## What changed from cut 2, and why

The owner's notes on cut 2: it does not explain Proviso; it should be easy to understand and more interesting; the music is flat; show the product in use; give SERV Reasoning and the Kite payment highlighted sequences with real usage.

- **Plain words.** One caption at a time, in the same place, one idea each. The film now says what a vault promises, that its curator can add more, that each change waits in a queue, and that Proviso reads the queue. The insider words (cap, stated text, allocation) are gone from the captions.
- **The answer.** The film shows what a user gets: "Hold.", and later all three answers with a real case each.
- **Live use.** A cursor picks the vault on the home page, opens the vault page and runs a check; the five steps arrive as they do on the site. An agent's question and the service's own reply follow.
- **SERV Reasoning and Kite Passport.** Two bars each, with the sponsor's logo, a moving spotlight and counted numbers from the project's own documents.
- **Music.** A new track with real bass and two drops. The name lands on the first drop, "Hold." on the second, the mark on the end hit.

## Measured

| | Cut 1 | Cut 2 | Cut 3 |
|---|---|---|---|
| Length | 60 s | 39.6 s | 60 s |
| Still before the end card | 61% | 19% | 27% |
| Median frame difference | 0.26 | 4.07 | 2.63 |
| Hard cuts and whips | 1 | 17 | 10 |
| Loudness | -14.7 LUFS | -14.9 LUFS | -15.1 LUFS |
| Bass under 120 Hz in the loud part | about -16 dB after 19 s of none | the same track | about -15 dB from 15 s |

Cut 3 is stiller than cut 2 because it holds captions long enough to read and shows real pages. Method and command: `cut2/REVIEW.md`.

True peak on the draft: -1.0 dBTP. The drops in the music land at 15.00 s and 30.00 s, measured beat by beat on the render.

## Not checked

- The sound was measured, not heard. The track is spliced once, at 43.125 s, from one bar of its second drop back to an earlier one; the level is the same on both sides, but nobody has listened to it.
- The 4K, 60 fps master has not been rendered.
- The live pages are rebuilt from the site's own markup and styles, not screen-recorded. The step text and the answers are what the live service returned on 9 Nov 23:14 UTC. If the site changes before the film goes out, they will differ.
- The agent scene shows the service's reply in the site's own code-panel style. It is not a recording of an agent app.
- No paid check was run for this film. The price shot cites the paid call of 9 Nov from the README.

## Weakest shots

- 4.2-7.0 s: after the two slips land, little moves until the counter travels.
- 31.9-33.7 s, the record and the Bitcoin block: light objects on a light ground, 1.9 s for a five-word caption and three objects.
- 37.5-39.4 s, the home page: the cursor is the only thing moving.
- 48.75-50.6 s, the agent's reply: small mono text; the reasons print too fast to read.
- The Telegram screenshot is soft; it came from a 645 px wide capture.

## Warnings kept on purpose

- `line_unread` (24): sub-lines and real-page text in beats shorter than their reading floor. Every caption holds at least one bar.
- `text_below_floor` (2): check reads the unzoomed size of the site's rows; they render at 28 px or more.
- `contrast_aa_failure` (2): two single frames mid-animation (the highlighter arriving, the counter at 0).
- `negative_z_index` (19): highlighter strokes and the spotlight discs behind their own content.

## Lasseter's twelve principles

- Squash and stretch: skipped on purpose; type, pages and coins stay rigid.
- Anticipation: the music thins for three bars before the name; the track's own break and riser come before "Hold."; the cursor arrives before each click.
- Staging: one caption and one subject a shot; the spotlight disc says where to look in the SERV and Kite sequences.
- Straight ahead and pose to pose: whips, layer drops and cursor moves are pose to pose; counters, the wall and the rolling coins run straight ahead.
- Follow-through and overlapping action: coins roll on after their slips stop; the spotlight arrives a few frames before the number it lights; facts follow the payment back.
- Slow in and slow out: `power3.inOut` on whips, drops and the spotlight, `expo.out` on arrivals, linear only for drifts and typing.
- Arcs: the term lifting out of the sentence and the facts returning travel on diagonals; the cursor moves in straight lines, which is the weak point.
- Secondary action: blur on whips, the highlighter after its line, labels after their numbers.
- Timing: everything on the 0.47 s beat; one number, one step or one token a beat.
- Exaggeration: "Proviso" at 340 px and "Hold." at 520 px, each with a shake, on the two drops.
- Solid drawing: real pages keep their own layout and type; the engraving is only moved and scaled; logos are the sponsors' own files.
- Appeal: plain words, real screens, real numbers.

## Revision after the outside review (10 Nov)

Codex and Agy reviewed the draft; all ten fixes are applied and the draft re-rendered (`renders/v3-draft.mp4`, 60 s). `npx hyperframes check`: 0 errors.

1. Kite is captioned "used when a vault's words name an asset class" and tied to the kBTC comparison (Sentora RLUSD Main, "Bitcoin wrappers", No call). The compare shot says К3 names an issuer and uses code's own list.
2. The live check carries "9 Nov: ... Nothing is in the queue. Nothing is lent against AERO or VVV."
3. Each answer has a plain meaning: do not deposit yet; Proviso cannot compare; all within its own words.
4. The facts Kite returns land earlier and hold about a beat.
5. SERV leads with 61% to 83% (same decision when the same text is run twice); the counts are one line under it.
6. The film opens on the conflict: "This vault says: Coinbase wrappers." then "Its curator queued AERO and VVV."
7. The queue is drawn as three stages, with "cap 5,000,000 USDC" on each slip.
8. Three dated milestones replace the record shot and the clock's return.
9. The live check starts on the vault page and runs in three bars; the agent's question and reply get two bars.
10. "Check a Morpho vault yourself."; the price shot says who pays whom; the end card ends on the `claude mcp add` line.

Measured after the fixes: 33% still before the end card (27% before them; the three-date shot and the queue stages are stiller than the shots they replaced), median 2.33, 11 cuts; -15.1 LUFS, true peak -1.0 dBTP.

Open: one lint warning, two rotation tweens on the VVV coin overlap for 0.16 s at 5.1 s (not visible in the frames checked). The sound is still unheard. The 4K master is not rendered.

## Owner's notes, 10 Nov (applied)

- The film opens with one plain sentence: "Proviso checks that your vaults do what they say." (bars 0-1). The vault page and the queue each move two bars later, and the clock tower is two bars instead of four, so the name still lands on the drop at 15.0 s.
- The OpenServ and Kite logos lead every line that names them: the two sequence titles, the two price lines, and the end card. They are the logo files already in the project, the ones the live site shows.
- Measured after these two changes: 39% still before the end card (the opening sentence holds for 3.75 s and the clock shot is half as long), 12 cuts, -15.2 LUFS, true peak -1.3 dBTP. Check: 0 errors.

## The "it looks like slides" pass, 10 Nov (text only; the owner does not want a voiceover)

- **Words like speech.** Captions arrive a word every third of a beat instead of whole. The opening sentence is said a line at a time on beats 1, 3 and 5. "On record first." lands with the first date and "Then it took effect." with the last. In the SERV, Kite and Code titles the name lands first and the rest follows.
- **Joined shots.** The marked phrase of the opening flies to where the next caption's marked phrase sits. The two tokens roll off the vault page to the right and the next shot picks them up from the left. "Hold." drops to where the first date stands. A cursor clicks the record row and the live site opens from that point. The counter's match cut is kept.
- **Motion in the holds.** The opening sentence sits over the engraved town, which drifts the whole time (the site's own hero treatment). The counter glides for 1.1 s. The camera travels along the three dates and pulls back to show the gap. The frame pushes in on the agent's reply. The price lines slide in.
- **Sounds on actions,** from HyperFrames' bundled library (no download): a pop as each token lands, a whoosh on three whips, a click on each of the two cursor clicks, typing under the agent's question.

Measured: 25% still before the end card (39% before this pass; the target of under 20% is not met), median 2.76, 12 cuts, -15.1 LUFS, true peak -1.1 dBTP. Check: 0 errors.

Still open: the sound, including the new effects, is unheard; two lint warnings about overlapping tweens (the VVV coin at about 9 s, and one more from this pass); the 4K master is not rendered.

## Re-cut after comparing with DeFi launch films, 10 Nov

A research agent examined eight publisher-made launch films frame by frame, without sound (Aave App x2, MetaMask Swaps, Coinbase Wallet, dYdX, MetaMask Money Account, Phantom, Uniswap Wallet); four were spot-checked by title and channel. Findings: 30-60 s (median 49 s); six of eight have no voice and no person; seven of eight never explain mechanism; captions of two to six words; one large viewer-facing number per card; screens cropped to one panel in a device or window; the ending is the logo and one place to go, 3 s or less. Their median stillness is 22% and their median cut count is 7.

Applied (draft `renders/v4-draft.mp4`, 54.4 s):

1. **Outcome first.** The case takes bars 2-7 and "Hold." lands on the first drop at 15.0 s. How it was decided (dates, SERV, Kite, the comparison) follows, and the name with "151 vaults, every 15 minutes" takes the second drop at 30.0 s. The payoff shot and the "Not Coinbase wrappers. So Proviso answers:" break are cut.
2. **Shorter captions.** Every caption is six words or fewer except the opening sentence the owner asked for.
3. **Cropped screens.** The vault page shows its stated text at about 57 px; the live check starts already cropped on its button.
4. **One-line ending.** The mark, the name, the address and two small sponsor logos, 3.75 s. The `claude mcp add` line moved into the agent scene.

Not applied, on purpose: the films show viewer-facing numbers only; the SERV and Kite figures stay because the owner asked for those sequences.

Measured: 26% still before the end card, median 2.75, 10 cuts, -15.1 LUFS, true peak -1.0 dBTP. The drops land at 15.00 s and 30.00 s and the end hit at 50.62 s, measured beat by beat. Check: 0 errors.

Still open: the sound is unheard; two lint warnings about overlapping tweens; the 4K master is not rendered. `renders/v3-draft.mp4` is the 60 s order before this re-cut.

## Master, 10 Nov

Rendered after the owner asked for the video to be made ready.

| File | Size | Video | Sound |
|---|---|---|---|
| `renders/proviso-promo-v4-master-4k.mp4` | 50.3 MB | 3840 x 2160, 60 fps, 3,263 frames, 54.38 s, H.264 High, CRF 16 | AAC 48 kHz stereo, -15.1 LUFS, true peak -1.0 dBTP |
| `renders/proviso-promo-v4-x-1080p.mp4` | 16.9 MB | 1920 x 1080, 60 fps, H.264 High, CRF 17, made from the master | the same |

Checked: twelve frames decoded from the master, one from each shot, and one crop at full 4K size (text and logos are sharp). Not checked: nobody has listened to the sound. The two lint warnings about overlapping tweens are still there.

The files named `cut1-...` in `renders/` are the rejected first cut.
