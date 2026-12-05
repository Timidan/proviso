# Review: Proviso promo, "The three-day window" (storyline A)

Status: built to a Studio preview. Not rendered. `npx hyperframes check` has 0 errors, 0 audio findings.

## Creative calls
- Storyline A, as picked. The film is one continuous camera over the site's own banknote engraving (0:00-0:21 and 0:36-0:44), cut into the real product pages for the proof, then three real screens for the claim.
- Text over the engraving sits on paper strips (the label grammar from SPEC) so the engraving is never dimmed or redrawn.
- Colour/shape transitions, each from an object on screen: zoom through the search card's Outside line (hero -> proof), plum wipe (steps -> page headline), zoom through the Bitcoin line (proof -> clock), iris from the clock face (clock -> plum claim), a paper container that morphs Telegram -> wallet page -> API card, the marker band carrying the P mark.
- Music is HeyGen 0bfa4630, 100 BPM; every cut and camera move sits on its bar lines (see SPEC build notes).

## Measured
- check: 0 errors. Warnings kept on purpose: `text_below_floor` and `line_unread` on the zoomed product UI (the check reads the unzoomed CSS size; the rendered sizes are 26-36 px, seen in snapshots), `negative_z_index` (the highlighter strokes sit behind their text inside `isolation: isolate`), `contrast_aa_failure` on "outside the stated text" (the check ignores the lavender stroke behind it; red on lavender is readable), `line_unread` on the home hero's small sub-line (secondary copy; the headline holds 1.2 s as SPEC says).
- Source music is -15.0 LUFS integrated over the used 60 s, true peak -0.2 dB; the mix adds gain 0.95, a -1.5 dB limiter and a 0.1 s dip at the counter's zero. The delivered mix was not rendered, so the final -16..-14 LUFS / -1 dBTP is not confirmed.

## Not checked
- Sound was measured, not heard. No render was made, so no ffprobe check of the 4K master.
- The Telegram beat is a placeholder.

## Weakest shots
- Proof (0:21-0:36) is faithful but plain: real table rows at 2.6x on paper. With more time, give each beat one object that moves between steps instead of rows appearing.
- The clock no longer sweeps (hands removed per review); the counter label carries the time.
- The highlighter is low contrast on paper (the specified #EAD9EE on #F6ECDF).

## Revision 2 (coordinator notes)
- Opening: camera now starts at 1.6x with the vault door the subject; sentence is 56 px, first strip about 80% of frame width at frame 0; highlight by 2.4 s.
- Proof: rows arrive within 0-0.2 s of the cut; earlier rows dim to 45% as the next arrives (steps 1-6, then Kite row, record row, hashes, timeline stack on one page so the whole trail shows at the Bitcoin beat). The plum headline crosses before the beat and is on screen, marker drawn, at 28.8 s.
- Overlay clock hands removed; the painted clock stays as drawn.
- Telegram placeholder: paper card, 1 px ink rule, Plex-style mono 30 px text (rendered with Liberation Mono inside the PNG, since Plex Mono is not on disk), title on screen at the cut.
- End card: full-width marker band across the centre (142 px, about 1.2x cap height) draws in 24 frames, the mark rides on it; no detached block.
- Mono lines (kicker, tags, counter, hash line, URL) enter whole with a blur-in, not by clip.
- Payoff stamps are 48 px, right-aligned beside the counter (counter, then stamp, then title).
- Still short: proof beats 1 and 5 still leave the lower half of the frame empty (rows 1-2 or the Kite row only); the proof table is 2.6x only in steps 1-6 (the stacked trail is 2.0x to fit); highlighter contrast is low on paper; the 0:21.9 frame has "Code" for row 2 still wiping in.

## Revision 3 (proof shot only)
- Titles in the proof shot now sit inside the 80% title-safe box (x 192, y 104); the Bitcoin title leaves before the zoom-through so nothing crosses the top edge at 35.5.
- The proof is a centred column 1536 px wide (x 192-1728) at 2.8x: step labels about 36 px, details about 34 px, Done-by labels (Code / SERV / Kite) right-aligned. The stack is centred while it fits, then one power2.inOut camera move per new row keeps the newest row at the bottom. Earlier rows keep dimming to 45%.
- Kite beat and record + timeline beats use the same 2.8x column, centred.
- Still short: beat 1 (two rows) leaves about 220 px empty at the bottom; as the stack grows past one screen, the first rows and the Kite row scroll out of frame, so the whole trail is no longer visible at once at the Bitcoin beat (the dimmed record row and hashes are). Fixed in revision 4.

## Revision 4 (proof shot only)
- Beat 1 (0:21.6-0:24): the read step now shows what it found in the queue, "VVV · cap 5,000,000 USDC · can take effect 5 Nov 13:51 UTC", wiped in like SERV's term. The stack now runs from y 276 to 926, so the lower fifth is no longer empty. The read and pinned rows both stay lit until SERV's row arrives.
- Beats 5-7 (0:31-0:36): the Kite row shows the purchase as its own line, "Paid $0.005 through Kite Passport · Base tx 0xc61b9d5e…d20230". The caption above it, the two table headers and the 2-line meta are gone. The hashes and the Bitcoin timeline sit side by side, so at 0:35.2 the Kite row, the record row, both hashes and block 974419 are all on screen at 2.8x. No header descenders peek in at the top.
- "Anchored in Bitcoin" sits outside the zooming stage. It holds 1.1 s, above the 1.05 s floor, with no overlap with "Recorded, hash-linked". It leaves as the zoom starts. The zoom is 0.6 s now (it was 0.8 s) and aims at the centre of the Bitcoin line.
- Checked: the record row's hash ends at x 1703, inside the 1728 title-safe edge. Nothing in the proof shot is past action-safe.
- Still open, not in this shot's fixes: the plum headline's mono line "Recorded 2 Nov 23:18 UTC · Base · Check cef46241066c" is on screen 1.6 s, under check's 2.4 s floor for 9 words. Check's 12 px floor warning on "Step" at 0:21.75 reads the pre-zoom size; it renders at about 34 px.

## Revision 5 (claim beat and end card)
- The Telegram card is a real screenshot of the Proviso_alerts group (the connect message and the two K3 posts from the record), cropped to the card's 1000:790 shape and resized with Lanczos to 2000 x 1580 for the 4K master. It came from a 645 px wide screen capture, so its text is soft at 4K.
- The price line now reads "Agents pay $0.02 a check on OpenServ's x402 Agent Market" and sits on the end card, under the URL, from 2.6 s into the card to the end (about 4.5 s; the floor for 11 words is 2.85 s). On the claim beat it was on screen 1.3 s.
- Cost: the claim beat's last 2.4 s leave about 300 px empty under the MCP panel.
- Still open: the MCP panel's two text lines hold 1.93 s, under check's 2.17 s and 2.85 s floors.

## Lasseter's twelve principles
- Squash and stretch: skipped on purpose (rigid paper and type); the closest thing is the marker stroke stretching left to right with a ragged end.
- Anticipation: rows and titles start 0.15-0.5 s before their bar so the hit lands on the beat; the counter crawls before expo.in rushes it.
- Staging: one idea per frame, the hero on the lit side (clock right, strips left), titles dead still once landed.
- Straight ahead and pose to pose: camera is pose to pose (five set cameras, eased between); the counter and hands run straight ahead on linear time.
- Follow-through and overlapping action: secondary elements start 6-12 frames after the hero (tags 12 frames apart, pins after tags, term after the SERV row); the camera settles with expo.out after zoom cuts.
- Slow in and slow out: power2.inOut on every camera move, expo.out on arrivals, power3.in on exits; the counter uses expo.in on purpose.
- Arcs: the pan and tilt travel diagonally and the mark rides the band in a straight line; the camera path is the weak point (no true arcs).
- Secondary action: motion blur on pans, tags and pins after the banners, highlighter after its text.
- Timing: snapped to the track's bars; the 62:33:00 run takes exactly 120 frames and stops dead on a bar; dimming earlier rows overlaps each new row's arrival.
- Exaggeration: the counter's expo.in rush and the 96 px payoff title; everything else stays restrained.
- Solid drawing: the engraving is never warped, recoloured or overlaid on the clock; the camera only translates and scales it (the overlay hands were removed).
- Appeal: the real engraving, one lavender marker, plain type; no effects.
