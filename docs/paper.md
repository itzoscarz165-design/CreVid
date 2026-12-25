# Paper-cut vertical shorts

CreVid can build a **vertical (9:16) paper-cut motion short**: flat sheets of colour that slide over
each other with an offset cast shadow and a slight hand-cut rotation, on warm paper stock instead of
the dark studio palette. It uses the same deterministic scene format, the same six quality gates, the
same player, and the same local MP4/WebM export as every other scene.

**What it is not:** this is cut-paper *motion graphics*, not a paper-puppet film. There are no
characters, painted sets, textures, music, or camera moves. See [Limits](#limits) for the full list.
For jointed characters and camera work, see [docs/puppet.md](puppet.md).

## Ask for it

Include any of these in a prompt and the built-in demo switches format automatically:

`paper` · `papercut` · `paper-cut` · `stop-motion` · `collage` · `cut-out` · `tiktok` · `reel` ·
`short-form` · `vertical` · `9:16` · `portrait` · `upright`

Examples:

```text
Make a 20-second paper-cut short about starting something new
Create a TikTok paper short for a coffee brand
Animate a vertical stop-motion collage about winter
```

Live AI uses the same trigger words: the scene prompt in [`server/ai.ts`](../server/ai.ts) tells the
model to switch to the portrait stage and the paper palette for those requests.

## Format

| | Landscape spot | Paper-cut short |
| --- | --- | --- |
| Stage | 1600 × 900 | 900 × 1600 |
| Safe frame | x 56–1544, y 48–852 | x 56–844, y 48–1552 |
| Runtime | 8–18 s | 16–30 s (demo default 24 s) |
| Beats | 2–4 | 4 |
| Export | 1280×720 / 1920×1080 | 720×1280 / 1080×1920 |

Beat durations are 2.4–8 s, elements stay at 8 per beat and 56 keyframes per beat, and no keyframe
may sit more than 1.8 s away from its neighbour — the same budget every other scene obeys.

## The four beats

1. **Paper cover** — a large sheet with an offset shadow and a terracotta tape strip across its top
   edge, a small `PAPER / MOTION STUDY` kicker, the subject in up to two hand-set lines, a
   `CUT PAPER, THEN MOVE` sub-line, and the studio tag.
2. **Layered steps** — three cut cards (with a stack shadow) sliding in at slightly different angles,
   numbered `01 CUT THE SHAPE`, `02 LAYER THE PIECES`, `03 MAKE IT MOVE`.
3. **Paper quote** — a kraft sheet layered over a pale offcut that peeks out of its top-left corner,
   with a quotation mark, a statement line, a muted sub-line, and two accent scraps.
4. **Resolved card** — a closing card over a shallow kraft offcut, with an accent dot,
   `MAKE IT MOVE`, and the studio tag.

Palette: background `#F4EAD8`, ink `#241D16`, accent `#A83E26`, muted `#6E5D48`, sheets `#FFFDF7`,
kraft `#EFE0C4`, shadow `#E2D2B4`. Text colours were chosen to clear the 4.5:1 contrast gate on every
surface they actually sit on, not only on the background.

## How the motion is built

`paperFrames()` in [`shared/paper.ts`](../shared/paper.ts) turns one entrance and one settle pose into
at most seven keyframes: an opacity/offset entrance with `ease-out`, then evenly spaced slides with a
small drift and a `sin`-shaped rotation wobble. Pieces arrive with staggered delays so they layer over
each other like sheets of paper being placed by hand. The quality gate compares rendered visible-motion
snapshots throughout each beat, so frequent static keyframes cannot disguise a dead hold.

Everything is deterministic: no randomness, wall-clock time, textures, filters, or external assets.

## Limits

- Flat vector sheets only — no cut-out photographs, textures, torn edges, or curved cut lines.
- No characters or puppets: each element is one rigid body, and a beat holds at most eight elements.
- No music or sound effects; narration (optional) is the only audio, and it needs a separate TTS key.
- Vertical output is 9:16 only. Landscape stays 8–18 s; the longer 16–30 s range is reserved for the
  portrait format.
- Automated gates prove geometry, contrast, timing, and budget — not taste. A human review is still
  required before publishing.

## Verify

```bash
npm run check
```

`server/paper-scene.test.ts` covers format detection, the 16–30 s clamp, all six gates across paper
prompts, long-title line splitting, element/keyframe budgets, portrait safe-frame rejection, the
landscape fallback, and the demo reply copy. `server/stage.test.ts` covers stage geometry, safe
frames, runtime limits, and portrait export dimensions.
