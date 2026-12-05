# Review: Proviso promo, "The clock runs out" (storyline A, re-cut)

Status on 10 Nov 2026: built to a Studio preview and a 1080p, 30 fps draft (`renders/v2-draft.mp4`). The 4K master is not rendered; it waits for approval of the preview. `npx hyperframes check` has 0 errors.

The rejected 60 s cut, with its own SPEC and REVIEW, is in `cut1/`.

## Creative calls

- Same story, new form: result first, then rewind. The clock runs out in near-silence, "Took effect" hits, the counter spins back to 62:33:00 and the film shows how Proviso had it on record.
- 39.6 s instead of 60 s. Every cut is on a beat of the track (0.6 s), every layout change on a bar or half bar.
- Grounds alternate so each cut lands: engraving paper, plum, page white.
- The banners in the engraving are not used for AERO and VVV. Each token gets its own shot with the site's logo file, its name and its cap counting up, because the banner logos are about 50 px wide in the engraving.
- The proof is one track of seven panels. The camera whips to the next panel on each beat and one paper slip (the queued change) rides with it for the first four.
- The check beat shows the comparison: the term's quote is laid over the vault's own words before both are ruled.
- The verdict quotes the clause under the headline, as the site's own alert does.
- The permission line sits in the low, where there is time to read it; "Lent 0 USDC" sits under "Took effect".
- Kept the same music track. Its own quiet opening and its drop at 38.4 s give the low and the hit; the first cut started after the opening and never used either. No new file was downloaded. The riser is the first 0.42 s of the existing impact, reversed.
- Not built: "The small print" and "One line, 2 Nov to 5 Nov" (STORYLINES.md).

## Measured

Method: sample the render at 5 fps, downscale to 64 x 36, take the mean absolute RGB difference from the previous sample. Under 1 is still, 50 or more is a cut.

| | Rejected cut | This draft | References |
|---|---|---|---|
| Length | 60 s | 39.6 s | 30-35 s |
| Still before the end card | 61% | 19% | 8-20% |
| Median difference | 0.26 | 4.07 | 3.1-5.0 |
| Cuts and whips | 1 | 17 | |

```bash
ffmpeg -v error -i renders/v2-draft.mp4 -vf "fps=5,scale=64:36" -f rawvideo -pix_fmt rgb24 - | python3 -c "
import sys,statistics as s
b=sys.stdin.buffer.read(); n=64*36*3; fr=[b[i:i+n] for i in range(0,len(b),n) if len(b[i:i+n])==n]
d=[0.0]+[sum(abs(x-y) for x,y in zip(fr[i],fr[i-1]))/n for i in range(1,len(fr))]; d=d[:174]
print('still%',round(100*sum(x<1 for x in d)/len(d)),'median',round(s.median(d),2),'cuts',sum(x>=50 for x in d))"
```

Sound, on the draft: -14.9 LUFS integrated, true peak -1.1 dBTP, no clipping. RMS by section: about -23 dB for the hook and the queue, about -45 dB in the low, silence from 11.4 s, the hit at 12.0 s, about -15 dB from there to the fade.

## Not checked

- The sound was measured, not heard. The joins between the three pieces of the track (7.2 s, 12.0 s) sit on bar lines of the file, but nobody has listened to them.
- The 4K, 60 fps master has not been rendered, so nothing is confirmed about it.
- The Telegram screenshot came from a 645 px wide capture. Its text is soft at 1080p and will be softer at 4K.

## Weakest shots

- 5.4-7.2 s, "Neither is a Coinbase wrapper": after the highlighter lands, about 0.5 s with nothing moving. With more time, bring the vault's clause back beside it.
- 25.6-26.4 s, the Bitcoin block: lands and holds 0.7 s. It works as a breath before the wall, but it is the quietest proof beat.
- 31.2-34.8 s, three ways in: 1.2 s a screen. A viewer gets Telegram, a wallet page and a terminal line; nobody reads the alert.
- The hero lines on the engraving sit in the top 37% of the frame because that is where the sky is clear.

## Warnings kept on purpose

- `line_unread` (33): titles and sub-lines in the 1.2 s beats are on screen less than 0.5 s plus 0.3 s a word. This is the montage; the lines a stranger must read ("Neither is a Coinbase wrapper", "Took effect", "Proviso had it on record", the verdict, "151 vaults", "On record 2½ days earlier", the end card) all hold their time.
- `text_below_floor` (2): check reads the unzoomed CSS size of the site rows; they render at 36-39 px.
- `negative_z_index` (16): highlighter strokes behind their own text inside `isolation: isolate`.
- Layout notes at 15.4 s and 28.6 s are elements mid-whip.

## Lasseter's twelve principles

- Squash and stretch: skipped on purpose; paper, type and coins stay rigid. The closest thing is the highlighter stretching left to right with a ragged end.
- Anticipation: the tick stops, 0.25 s of silence and a reverse swell come before the impact; each whip starts 0.22 s before its beat; the counter crawls before it rushes.
- Staging: one idea a shot, type on the clear side of the frame (sky left, tower right), the ground flipping so the new shot reads at once.
- Straight ahead and pose to pose: camera whips and panel layouts are pose to pose; the counter, the wall and the rolling coins run straight ahead.
- Follow-through and overlapping action: the coin rolls on to rest after it arrives; the slip settles after the whip; sub-lines land 0.2-0.4 s after their hero.
- Slow in and slow out: `power3.inOut` on whips, `expo.out` on arrivals, `power2.in` on the countdown; the counter stopping dead is the deliberate exception.
- Arcs: the coin's roll and the term lifting out of the sentence travel on diagonals; the camera itself moves in straight lines, which is still the weak point.
- Secondary action: blur on every whip, the highlighter after its line, the cap counting while the coin rolls.
- Timing: everything on the 0.6 s beat; the low is 4.2 s, the hold 0.6 s, the impact lands on the track's own drop.
- Exaggeration: the 300 px "Took effect" with the only shake in the film; the counter spinning back 62 hours in 0.85 s.
- Solid drawing: the engraving is only translated and scaled, never warped or recoloured; real logos and real rows keep their proportions.
- Appeal: the site's own engraving, one highlighter, plain type, real data.
