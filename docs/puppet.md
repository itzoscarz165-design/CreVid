# Paper-puppet shorts

CreVid can build a **paper-puppet short**: a cut-out figure rigged from joints, moving through layered
paper scenery with a per-shot camera that pans and zooms. It is the third scene format next to the
landscape spot and the flat paper-cut vertical, and it uses the same deterministic scene format, the
same six quality gates, the same player, and the same local MP4/WebM export.

**What it is not:** this is CreVid's own approximation of a paper-puppet film — vector cut-out parts
on vector sets. It is not a reproduction of any external pipeline, and it has no painted textures,
acted audio, music, or sound effects. See [Limits](#limits).

## Ask for it

The demo switches to this format when a prompt names the character work:

`puppet` · `paper puppet` · `marionette` · `jointed` · `cut-out character` · `paper character` ·
`animated character`

Add `landscape`, `wide`, `16:9`, or `cinematic` to get the wide stage instead of the upright one.

```text
Make a 36-second paper puppet short about a fox crossing a river
Make a landscape puppet animation about a lighthouse keeper
Create a 36-second vertical paper puppet TikTok about a fox crossing a wall
```

For explicit **TikTok**, **Reels**, **Shorts**, or **short-form** vertical requests, the built-in demo
adds a prompt-fitted opening hook, chapter tabs, and a `FOLLOW FOR MORE · CREVID` closing CTA. The
obstacle and leap shots gain an anticipation crouch, and the landing uses damped root, arm, head, and
tail follow-through before coming to rest. These changes are opt-in: ordinary puppet prompts keep the
original six-shot presentation and identical motion keys. The welcome
screen's **Puppet vertical** card demonstrates the paper-2D TikTok variant without adding another card.

Examples live in [`shared/puppet.ts`](../shared/puppet.ts); live AI follows the same trigger words
plus the puppet and short-form rules in the scene prompt in [`server/ai.ts`](../server/ai.ts).

## Format

| | Spot | Paper-cut | Puppet |
| --- | --- | --- | --- |
| Stage | 1600 × 900 | 900 × 1600 | 900 × 1600 or 1600 × 900 |
| Runtime (rules) | 8–18 s | 16–30 s | 20–90 s |
| Runtime (demo) | 8–18 s | 16–30 s, default 24 s | **24–48 s, default 36 s** |
| Beats | 2–4 | 4 | 4–12; the demo stages 6 |
| Max beat | 8 s | 8 s | 12 s |
| Elements / keys per beat | 8 / 56 | 8 / 56 | 40 / 240 |
| Joint depth | 0 | 0 | 3 |
| Camera | no | no | per shot |
| Sprites | no | no | local `/assets` only |

The rules allow a 20–90 s puppet short because a streaming model may pace a longer story; the
built-in demo clamps to 24–48 s so it stays close to an upright short and inside the render budget.
Both numbers are deliberate, and neither widens another format's range.

## The rig

The character is a group joint (`puppet`) whose children are joints:

```text
puppet ── tail, torso and torso-patch
       ├─ leg-left ── upper sheet, hip └─ shin ── lower sheet, foot
       ├─ leg-right ─ upper sheet, hip └─ shin ── lower sheet, foot
       ├─ arm-left ── upper sheet └─ forearm ── lower sheet, hand
       ├─ arm-right ─ upper sheet └─ forearm ── lower sheet, hand
       └─ head ── ears, head-paper, cheeks, muzzle, eyes, nose and smile
```

A joint's `rotation` carries its parts, so a limb swings from the shoulder or hip instead of spinning
around its own centre. The nested forearm and shin joints add elbow and knee bends; in the walk their
left/right bends alternate. Child `x`/`y` are **joint-local**, with the pivot at `0,0`; that is why the
schema allows negative coordinates for nested parts while the reviewer still checks the composed
geometry against the safe frame. The walk also translates the root through the set while the scenery
moves at separate parallax rates.

Every joint has overlapping paint at its pivot, and the composition gate enforces it: for each joint the
reviewer samples the shot, flattens the joint's paint into the joint's own frame, and fails the scene
with `joint … leaves a gap at its pivot` when nothing reaches `0,0`. A rotating limb without that
overlap tears a visible seam the moment the shot moves.

## Camera

Each beat carries an optional `camera` array of the same keyframe shape as an element. `x`/`y` is the
view centre in stage units and `scale` is the zoom (1 = the whole stage, larger = closer). The player
and exporter apply it as one wrapper group:

```text
translate(width / 2, height / 2) · scale(camera.scale) · translate(-camera.x, -camera.y)
```

`reviewCamera` rejects a zoom below 1 and any view that leaves the stage — at keyframes **and**
between them, using the same eased camera sampler as the player and exporter. Exact spring extrema are
also reviewed, since a pan can slide out of frame mid-move even when both keys are legal. The composition
gate samples text against the zoomed camera viewport, not just the outer stage safe frame; this keeps
TikTok hooks, chapter tabs, and CTAs visible during pushes and pans. The demo authors its keys as
fractions of the stage and clamps them, so the same shot works on 9:16 and 16:9.

## Sprites

Cut-out art or painted set pieces can be sprites:

```json
{ "type": "sprite", "src": "/assets/name.png", "width": 600, "height": 400 }
```

`src` must be a local image under `/assets` with a `.png`, `.jpg`, `.jpeg`, `.webp`, or `.svg`
extension — no external URLs, no path traversal. The exporter preloads every sprite before encoding
and fails honestly if an image cannot be loaded rather than drawing a silent blank.

## The six shots

1. **First light** — the figure fades in over the hills while the camera creeps in.
2. **One idea** — a slow push-in as a paper thought balloon pops above the head.
3. **The walk** — the whole figure travels while arms and legs swing, elbows and knees alternate, and the scenery drifts at parallax rates.
4. **The paper wall** — a kraft sheet grows in front of the figure; the camera drifts right.
5. **The leap** — a full arc that lifts the articulated feet clear of the wall's top edge and travels across it in either aspect ratio.
6. **Resolved** — the figure settles and a title card rises with `MAKE IT MOVE` / `CREVID STUDIO`.

In the opt-in vertical short-form variant, shot 1 also carries a two-line hook card, shots 2–4 and 6
carry short chapter tabs, and the resolved card's small line becomes the follow CTA. Shot 5 deliberately
keeps the leap clear of overlays. All type is fitted and checked against the moving camera viewport.
The short-form leap crouches for its first 16% before a 74% travel arc; the settled shot's exponential
decay ends at the rest pose rather than leaving a permanent offset.

Palette: paper stock `#F4EAD8`, ink `#241D16`, terracotta `#A83E26`, muted `#6E5D48`, sheet
`#FFFDF7`, kraft `#EFE0C4`, hills `#E3D0AF`/`#D3BC95`, ground `#DCC9A6`.

## Limits

- **No audio.** There is no music, no ambience, and no sound effects, and no asset pipeline for them.
  Narration (optional) is synthesized separately and needs a TTS key.
- Vector cut-outs only: no textures, torn edges, or photographed puppets.
- The demo is one six-shot story, not a story engine: it stages the figure, hills, wall, and title
  card, and it does not act out arbitrary narration.
- Sprites must already exist in `public/assets/`; nothing is downloaded at render time.
- Automated gates prove geometry, contrast, timing, joint containment, camera framing, and budget —
  not taste. A human review is still required before publishing.

## Verify

```bash
npm run check
```

`server/puppet-scene.test.ts` covers format detection, the 24–48 s demo clamp, joint structure and
local offsets, nested elbows/knees, alternating walk bends and root travel, mid-leap foot clearance,
camera presence and movement, the joint-pivot failure, camera-outside-stage and zoom-out failures,
camera-clipped text, opt-in short-form overlays, long-hook fitting, anticipation and damped landing,
sprite acceptance and rejection, the element/keyframe/id budget, the landscape stage, the untouched
spot and paper formats, and the demo reply copy. `server/format.test.ts`, `server/stage.test.ts`, and
`server/paper-scene.test.ts` cover the shared format rules and the other two formats.

The puppet generator uses eight samples per moving timeline (the schema maximum) so the two walk
cycles retain their intended amplitude. Browser frame checks and screenshots are kept in gitignored
`.arena/` artifacts rather than committed as generated assets.
