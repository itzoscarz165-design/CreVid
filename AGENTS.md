# CreVid Studio — agent guide

## Verify before committing

Use Node 22+ and run:

```bash
npm run check
```

This command runs tests, TypeScript, the production build, and the dependency audit. For UI changes, also inspect desktop and mobile layouts in a browser, exercise the affected controls, and check for console/page errors and horizontal overflow. For video-export changes, encode real MP4/WebM files, verify exact duration, container signatures, dimensions, real-time playback and the ending, inspect chronological frames and optional captions, and test download-again, cancellation, and unsupported-codec behavior. A success toast or finite metadata alone is not verification.

## Keep the contract synchronized

1. `shared/scene.ts` is the scene-format source of truth; `shared/stage.ts` is the stage-geometry source of truth (aspect ratio, safe frame, runtime range, export dimensions).
2. `shared/quality.ts` is the quality-gate source of truth.
3. `shared/demo.ts` (with `shared/paper.ts` for vertical paper-cut shorts and `shared/puppet.ts` for jointed paper-puppet shorts) must produce scenes that pass the same reviewer used by the server.
4. `server/ai.ts` must describe the actual schema and quality rules to the provider.
5. `shared/providers.ts` and `docs/providers.md` must stay synchronized with the request adapters and documented compatibility.
6. `src/lib/videoExport.ts` must use the shared scene schema, motion sampler, and quality reviewer. Export discrete frames with explicit timestamps rather than wall-clock capture; do not bypass a failed gate or claim audio that is not synthesized.
7. Tests, README, and this guide must be updated in the same change when behavior changes.
8. `scripts/desktop-launcher.mjs` owns desktop start/reuse/stop behavior; `scripts/create-desktop-launcher.mjs` owns Linux/macOS/Windows shortcut generation. Preserve loopback-only startup, health-contract checks, existing-server reuse, and exact-process verification before stopping a recorded PID. Keep README, `docs/START_HERE.md`, and `docs/production.md` synchronized, and state honestly when a native OS shortcut could only be fixture/mock-tested.

Do not weaken a gate or delete a regression test merely to make a scene pass. Fix the scene or the reviewer’s incorrect measurement, then prove both the valid and invalid cases.

## Quality rules

- Motion must be deterministic and seekable. Never use wall-clock time or random values inside scene data.
- Landscapes are 1600×900 and 8–18 s; vertical paper-cut scenes are 900×1600 and 16–30 s; paper-puppet scenes are either aspect and run 20–90 s (the demo clamps to 24–48 s). The puppet format raises the element, keyframe, and depth ceilings and is the only format that may use a camera or sprites, which must be local `/assets` images. Never widen one format's range to rescue a scene from the other.
- Preserve visible openings, intentional easing, exact timeline math, and completed endings.
- Check actual transformed geometry, including rotation and path data—not only element origins.
- Keep small props away from text. Text on an underlying card is valid only when the surface contrast also passes.
- Keep the render budget bounded and avoid filters, external assets, and executable content in scene data.
- Reduced-motion users get a static initial frame; explicit play remains available.

## Security and repository hygiene

- Never commit `.env` or `.crevid/`, log keys, return saved keys to React, or write them to browser storage. A transient key input may be sent only to the user’s own CreVid backend over a trusted local/same-origin connection.
- UI-saved provider settings belong in the ignored `.crevid/provider.json`; environment variables take precedence. Test key non-disclosure, redaction, destination changes, and disconnect behavior whenever provider setup changes.
- Remote provider URLs require HTTPS; loopback HTTP is allowed for local model servers. Preserve host and same-origin protections.
- Downloaded Drive references belong in the ignored `google_drive/` directory. Temporary analysis belongs in ignored `.arena/`.
- Do not commit the reference ZIP, Raycast video, browser binaries, screenshots used for analysis, generated videos, or generated dependencies. Keep export verification artifacts in ignored `.arena/`.
- Only `public/assets/` brand derivatives and deliberate documentation artwork belong in Git.
- Provider errors must be reported honestly; never silently substitute demo output for a failed live request.
- Desktop launcher state belongs in ignored `.crevid/desktop/` (or an explicitly isolated `CREVID_DESKTOP_STATE_DIR`). Never commit PID/log state, weaken the loopback guarantee, or kill a PID without verifying the recorded CreVid start-script command line. Launcher tests must isolate provider configuration and must not contact hosted providers.

For desktop-launcher changes, run `npx tsx --test scripts/*.test.mjs` in addition to the full gate. Exercise a real isolated start/health/reuse/stop cycle and the actual CLI entry point with a mock browser opener. Do not claim native Windows/macOS shortcut execution unless it ran on those operating systems.

## Commits

Use the repository’s configured owner identity. Write a descriptive subject and a body explaining the user-visible or quality-related change. Run verification before committing and sync the current branch after a successful milestone.
