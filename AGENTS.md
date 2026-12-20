# CreVid Studio — agent guide

## Verify before committing

Use Node 22+ and run:

```bash
npm run check
```

This command runs tests, TypeScript, the production build, and the dependency audit. For UI changes, also inspect desktop and mobile layouts in a browser, exercise the affected controls, and check for console/page errors and horizontal overflow.

## Keep the contract synchronized

1. `shared/scene.ts` is the scene-format source of truth.
2. `shared/quality.ts` is the quality-gate source of truth.
3. `shared/demo.ts` must produce scenes that pass the same reviewer used by the server.
4. `server/ai.ts` must describe the actual schema and quality rules to the provider.
5. Tests, README, and this guide must be updated in the same change when behavior changes.

Do not weaken a gate or delete a regression test merely to make a scene pass. Fix the scene or the reviewer’s incorrect measurement, then prove both the valid and invalid cases.

## Quality rules

- Motion must be deterministic and seekable. Never use wall-clock time or random values inside scene data.
- Preserve visible openings, intentional easing, exact timeline math, and completed endings.
- Check actual transformed geometry, including rotation and path data—not only element origins.
- Keep small props away from text. Text on an underlying card is valid only when the surface contrast also passes.
- Keep the render budget bounded and avoid filters, external assets, and executable content in scene data.
- Reduced-motion users get a static initial frame; explicit play remains available.

## Security and repository hygiene

- API keys belong only in server environment variables. Never commit `.env`, log keys, or send them to React.
- Downloaded Drive references belong in the ignored `google_drive/` directory. Temporary analysis belongs in ignored `.arena/`.
- Do not commit the reference ZIP, Raycast video, browser binaries, screenshots used for analysis, or generated dependencies.
- Only `public/assets/` brand derivatives and deliberate documentation artwork belong in Git.
- Provider errors must be reported honestly; never silently substitute demo output for a failed live request.

## Commits

Use the repository’s configured owner identity. Write a descriptive subject and a body explaining the user-visible or quality-related change. Run verification before committing and sync the current branch after a successful milestone.
