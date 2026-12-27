# CreVid Studio

**Describe an idea. Direct a scene. Pass the quality bar.**

CreVid Studio is a keyboard-first AI motion chatbot with a dark, Raycast-inspired workspace and the supplied CreVid Studio identity. It builds three formats: landscape motion spots, vertical 9:16 paper-cut shorts built from layered sheets, and jointed paper-puppet shorts in 9:16 or 16:9. The left navigation, chat history, right Workspace panel, and Live Canvas can be minimized; Live Canvas can also expand to fill the workspace, with a dedicated restore control when fully minimized. These choices are remembered in the browser. It turns a prompt into a deterministic, timed SVG scene, plays it in a live canvas, enforces six animation quality gates, and exports real local MP4 or WebM video.

Optional features add higher-resolution/frame-rate WebM export, separately configured AI narration, and Supabase accounts with manual cloud-library synchronization. **The local demo and export workflow remains available without any key or account.**

**React 19 · TypeScript · Node 22 · Express · Zod · SVG · Canvas · WebCodecs**

![CreVid Studio motion chat and live quality-controlled canvas](docs/studio.webp)

**New here?** Open **Start here** in the app (welcome screen, sidebar, top bar, Settings, or command palette) for a quick start, searchable guide to all 24 features, TikTok walkthrough, copyable attribution caption, and key/storage explanations.

- **[Beginner manual](docs/START_HERE.md)** — first scene, complete feature map, controls, exports, Settings, storage, and troubleshooting.
- **[TikTok workflow](docs/tiktok.md)** — vertical export, pre-post checklist, manual upload, and accurate open-source attribution. CreVid does not auto-post.
- **[Production runbook](docs/production.md)** — cross-platform local production, background services, reference HTTPS/VPS setup, backups, updates, and public-security requirements.

## Run it

Requires **Node.js 22 or newer** and a current browser with WebCodecs `VideoEncoder`/`VideoFrame` support for video export. Narration also requires `AudioEncoder`/`AudioData` and a supported audio codec. H.264, VP8/VP9, AAC, and Opus availability is checked before/during rendering. No FFmpeg installation or external rendering service is required.

### Desktop icons (recommended for local use)

Run this **once** from the project folder on the computer where you want the icons:

```bash
npm ci
npm run desktop
```

The second command builds the production app and creates two icons on the current user's desktop:

- **CreVid Studio** starts a local-only production server if one is not already healthy, waits for its health check, and opens your default browser. Double-clicking it again reuses the running server.
- **Stop CreVid Studio** stops only a server started by the shortcut. Closing the browser does not stop the server, and the Stop icon does not kill an unrelated process or a manually started `npm start` server.

After that one-time setup, **no terminal commands are needed for normal starts**. Demo mode and silent export need **0 API keys**. The shortcut always forces `HOST=127.0.0.1`, even if `.env` says otherwise, so it does not expose saved provider keys to your network. It respects `PORT` from the environment or `.env`, defaulting to `3000`; keep the same host/port so browser-local projects remain on the same storage origin.

- **Linux:** creates freedesktop `.desktop` entries and uses `xdg-open`. If the desktop marks a new entry as untrusted, right-click it and choose **Allow Launching**.
- **macOS:** creates local `CreVid Studio.app` and `Stop CreVid Studio.app` bundles and uses `open`.
- **Windows:** uses the included Windows PowerShell to create real `.lnk` shortcuts and opens the default browser through Windows.

Create the icons separately on each operating system; a Linux, macOS, or Windows shortcut is not portable to the others. Shortcuts contain absolute project/Node paths, so rerun `npm run desktop` after moving the project or changing its Node installation. Rerun it after code updates too—it rebuilds the app and refreshes the icons. Normal restarts do not download or rebuild anything.

Default launcher state and logs are in Git-ignored `.crevid/desktop/` (`server.json` and `server.log`). These are local launchers, **not signed distributable installers or auto-updaters**. A zero-setup customer download still needs OS-specific packaging, signing, and an update strategy.

### Development server

For development instead of the desktop production launcher:

```bash
npm ci
npm run dev
```

- Web app: `http://localhost:5173`
- API: `http://localhost:3001`
- No API key is required for the built-in demo or silent local export.

For a local-only installation, copy `.env.example` to `.env` and keep `HOST=127.0.0.1`. This limits both servers to your PC. The default host remains `0.0.0.0` for compatible development previews; do not enter a real key through a shared preview or tunnel.

### Production terminal alternative

```bash
npm run build
npm start
```

The production server serves both the built client and the API on port `3000` by default when `PORT` is not set. Set `HOST=127.0.0.1` for a local-only server and `PORT` to use another port. `npm start` uses a small cross-platform launcher, so it does not depend on POSIX-only environment-assignment syntax. The desktop commands `npm run desktop:start` and `npm run desktop:stop` are equivalent terminal alternatives to the icons.

For background services, HTTPS reverse proxies, provider setup, backups, troubleshooting, and the additional authentication/rate-limiting work required before public multi-user deployment, follow the **[production runbook](docs/production.md)**.

## Update a local copy

You **do not need to download anything each time you start CreVid**. After installation, double-click **CreVid Studio**, or use `npm run dev` / `npm start` if you prefer a terminal.

- **Git clone:** update with `git pull`, run `npm ci` when dependencies changed, then run `npm run desktop` to rebuild and refresh the icons before restarting.
- **ZIP download:** you need a newer ZIP only when you want updated code, not for normal startups. Before replacing a ZIP folder, back up its `.crevid/` directory if you saved provider keys there, and rerun `npm run desktop` in the new location. Your browser library is separate from the project folder; keep using the same browser profile and local port to retain it.

## Credential checklist

The connection dialogs explain which credentials each feature needs:

| Feature | Credential required |
| --- | --- |
| Built-in demo, local library, silent export, JSON export | **0 keys** |
| Live scene generation | **1 scene-provider secret**, or keyless local Ollama |
| AI narration | **1 separate narration-provider secret**, or a keyless loopback gateway |
| Higher-resolution/frame-rate WebM | **0 additional keys** |
| Cloud library | Server-configured **Supabase project URL + publishable/anon key**, plus your own account credentials |

A scene-provider credential is never reused implicitly for narration. Supabase service-role/secret keys are rejected and must never reach a browser.

**How to tell which key goes where:** check the selected model and API, not just the provider name or key format. Scene generation needs a **chat/text key** whose selected model supports a compatible scene API—OpenAI-shaped Chat Completions or native Gemini GenerateContent—and JSON output. Narration needs a **speech/TTS key** whose selected speech model and voice are enabled for the account and return audio. The same company does not guarantee both capabilities: a scene key may not include TTS access, and a TTS-only key cannot generate scenes. If one key explicitly includes both capabilities, you may enter it in both separate forms; CreVid never reuses it automatically. Confirm access in the provider dashboard, use **Save & test** for the specific configuration, and try the feature end to end; tests can consume free quota or incur a charge.

## Connect a scene-generation provider

The app works immediately in **Demo mode**. Demo mode uses deterministic, local storyboards—it is not a live language model.

For live generation, open **AI Connection** from the header or command palette:

1. Choose a local/free preset, a clearly labeled trial, a paid API, or **Custom compatible gateway**. Local and free-tier options are listed first; native Gemini GenerateContent is the default starting point.
2. Confirm the base URL, exact model ID, API shape, and plan/limits available to your key. Free labels are not guarantees for every account or model.
3. Enter your own API key. Local Ollama servers can leave it blank.
4. Choose **Save & test** or **Save without testing**. The test sends one small JSON request and can consume free quota or incur a charge; it does not prove complex scene quality.

The header changes from **Demo mode** to the configured model name. Leave the key field blank on later visits to retain the saved key, enter a new key to replace it, or disconnect to delete it.

See **[AI provider compatibility and free-option guidance](docs/providers.md)** for current plan caveats, endpoint differences, and security notes. Presets include Ollama, native Gemini, OpenRouter Free Models, Groq, Gemini OpenAI compatibility, Cloudflare Workers AI, Cerebras trial, OpenAI, DeepSeek, Mistral, Azure OpenAI, and custom gateways. Custom connections can select native Gemini or OpenAI-shaped requests, header auth, prompt-only JSON, omitted temperature, token fields, and reasoning effort. CreVid never silently falls back to Demo or a paid provider.

**Key safety:** after setup, the key is read only by the Express server. UI-saved settings live in the Git-ignored `.crevid/provider.json` on the server machine with owner-only file permissions where supported; the file is not encrypted at rest. The API never returns the key, and CreVid never writes it to browser storage, client code, logs, or Git. Remote providers require HTTPS. Environment variables in `.env` take precedence over UI-saved settings. Provider failures are shown honestly and never silently replaced with a demo result.

## Optional AI narration

Open **AI Connection → Set up narration** and configure a separate text-to-speech provider. Free-tier-eligible Gemini Interactions Flash-Lite TTS is the default starting point; paid Groq, ElevenLabs, legacy-marked OpenAI Speech, legacy Gemini GenerateContent, and custom wire-compatible gateways remain available. A keyless loopback gateway can use local software. Confirm the exact model, voice, output format, free quota, and plan with your account—free labels are not guarantees.

- **Save & test narration** synthesizes a short clip and can consume free quota or incur a charge; **Save without testing** makes no provider request.
- Narration settings and keys are separate in Git-ignored `.crevid/narration.json`; `NARRATION_*` environment variables take precedence.
- Export sends only approved beat captions to the narration provider. Audio is decoded and aligned locally at cumulative beat offsets, with separation padding and no caption/scene retiming.
- Overruns use bounded WSOLA tempo adjustment up to 2× with fit headroom. CreVid rejects unsafe fits rather than slicing speech or zero-filling missing audio.
- WebM uses Opus; MP4 probes AAC and then Opus according to browser support. Unsupported audio, provider errors, and cancellation stop narrated export honestly; silent export remains available.
- The completion dialog discloses that the voice is AI-generated.

See **[narration setup, timing, security, and codec notes](docs/narration.md)**. No real narration-provider request has succeeded during this milestone; mocked provider tests are not proof of account/model access.

## Paper-cut vertical shorts

Ask for a **paper-cut**, **cut-paper**, **collage**, **stop-motion**, **vertical**, **TikTok/Reels/shorts**, or **9:16** piece and the scene switches to a 900×1600 portrait stage with four beats and a 16–30 second runtime.

- Flat sheets of warm paper stock slide over each other with a darker offset rectangle behind them as a cast shadow, a tape strip and peeking offcuts for depth, a slight hand-cut rotation, and staggered entrances.
- The demo lays out a paper cover, three layered step cards, a paper quote, and a resolved closing card; live AI receives the same paper rules and portrait coordinate limits.
- Everything stays deterministic and inside the existing budget: 8 elements and 56 keyframes per beat, no textures, filters, random values, or external assets.
- Export renders **720×1280** or **1080×1920** MP4/WebM with optional burned-in captions and optional AI narration, exactly like the landscape format.
- Landscape spots keep their original 1600×900 stage and 8–18 second contract; the longer range belongs to the portrait format only.

This is cut-paper **motion graphics**, not a paper-puppet film: there are no characters, painted sets, textures, music, or camera moves. See **[paper-cut format, motion rules, and limits](docs/paper.md)**.

## Paper-puppet shorts

Choose **Paper puppet** on the welcome screen for a 36-second landscape demo or **Puppet vertical** for a 9:16 paper-2D TikTok demo, or ask for a **puppet**, **paper puppet**, **marionette**, **jointed**, or **cut-out character** piece. The demo creates a six-shot jointed cut-out short with layered scenery and camera pans/zooms. It defaults to 9:16; add **landscape**, **wide**, **16:9**, or **cinematic** for the wide stage. Explicit **TikTok**, **Reels**, **Shorts**, or **short-form** vertical puppet prompts add a camera-safe opening hook, chapter tabs, an anticipation crouch, damped landing follow-through, and a follow CTA without changing the ordinary demo.

The demo clamps runtime to **24–48 seconds** (default 36); the broader **20–90 second** format rule allows a live model to pace longer stories. Puppet scenes use vector cut-outs and local sprites only. **There is no music, ambience, SFX, or audio asset pipeline**; the short is silent unless narration is synthesized separately. See **[paper-puppet format, rig, camera, and limits](docs/puppet.md)**.

## Export a real video

Open **Export video** from the studio header or command palette. Choose a **YouTube, TikTok, Instagram Reels, YouTube Shorts, or LinkedIn preset**, or custom **MP4/WebM**, **720p/1080p**, **30/60 fps**, aspect ratio, and **0.5–30 Mbps** encoder bitrate. The dialog estimates MB from duration, bitrate, optional narration, and container overhead; actual codec size varies. Captions and AI narration remain optional, and actual codec support is checked honestly.

CreVid revalidates the scene and all six quality gates, draws discrete frames to a local canvas, and encodes them with WebCodecs. Pure-JavaScript muxers package the encoded chunks as H.264 MP4 or VP8/VP9 WebM with explicit frame timestamps.

- Rendering is **frame-by-frame, not real-time capture**. It may take longer than the scene; keep the tab visible. The dialog shows encoder stages, progress, and cancellation.
- A finished single file downloads automatically and appears in a ratio-correct built-in preview. **Download again** remains available.
- **Batch aspect ratios** independently review 16:9 and 9:16 conversions, skip failed variants with a reason, and expose individual download links without automatic batch downloads. Complete compositions are scaled uniformly and letterboxed—never cropped.
- The completion message reports the encoder-submitted frame count, dimensions, duration, size, and silent/narrated state.
- MP4 uses Fast Start metadata. WebM finalization includes the last frame’s display interval so its container duration matches the timeline.
- Silent export makes no narration request. Video frames never leave the browser; optional narration sends only beat captions to the separately configured TTS provider.
- Missing WebCodecs/codec support, encoder rejection, invalid audio timing, and other failures are reported without a successful partial download. Scene JSON export remains available.

Chromium release checks produced and fully played narrated 720p30 WebM (360 frames) and silent 1080p60 WebM (720 frames), both exactly 12.0s, with distinct chronological beat frames and clean endings. See the narration guide for decoded Opus alignment results and their limits.

## Director tools and reusable brands

- **Prompt comparison:** Enhance shows original and enhanced text side by side with additions highlighted. **Accept** keeps the editable draft; **Revert** restores the original. Neither action sends a generation request.
- **Clickable quality inspection:** Issue buttons seek to the sampled timestamp, pause playback, highlight the element, and show a suggested fix. Explicit seeks are honored even with reduced motion enabled.
- **Safe-area guides:** Title/caption-safe overlays plus approximate TikTok, Reels, Shorts, and YouTube interface guides are preview-only and never encoded into the video.
- **Caption designer:** Choose font, size, top/bottom position, text color, solid background, and deterministic word highlighting. The same style is used by the player and exporter; minimum size and text/highlight contrast are rechecked before application.
- **Reusable brand kits:** Save up to 12 local kits containing palette roles, typography and scale, caption style, motion personality, an optional existing-slot vector wordmark, and an embedded image logo. Applications are schema- and quality-checked before they replace the saved scene.
- **Image logos:** PNG, JPEG, and WebP files up to 3 MB are resized/re-encoded locally to a bounded embedded raster asset. SVG, remote URLs, and scripts are not accepted. The watermark is automatically placed inside the title-safe frame opposite the captions and is included in preview, JSON persistence, aspect conversion, and video export. Arbitrary logo positioning and animated logo rigs are not included.
- **A/B/C variants:** Compare the current scene with deterministic local **Bold** and **Calm** interpretations side by side. No provider request or generative charge is involved. Custom paper/puppet palettes are preserved to avoid unsafe recolors, and only passing variants can be kept.

## Workspace settings

Open **Settings** from the sidebar, top bar, workspace profile, or command palette. Changes save automatically in this browser and apply to the existing director, player, brand-upload, and export tools. Autoplay applies when a player/scene is created; opening Settings pauses hidden playback, and returning to the studio leaves the current scene paused rather than restarting it.

- **Director workflow:** Choose prompt-addition highlighting and side-by-side/stacked comparison, set the compact A/B/C preview timestamp, and choose whether newly uploaded logos start enabled. Caption designer, brand kits, and variants remain one click away.
- **Playback & accessibility:** Set autoplay, loop, speed, captions, reduced motion, and the default safe-area guide. Manual player controls remain temporary and never rewrite the saved defaults. An operating-system reduced-motion request always takes precedence, and guides are never encoded into exports.
- **Export defaults:** Choose the initial format, resolution, frame rate, recommended/custom bitrate, caption inclusion, and two-aspect batch selection. Platform presets and manual dialog controls can still override these values for that export.
- **Connections, quality & shortcuts:** Reach the existing provider, narration, account, quality-standard, and keyboard-help dialogs without duplicating credential handling.

Preferences are schema-validated and versioned under `crevid:settings:v1`; malformed or unavailable storage falls back safely and is reported. The confirmed reset restores preferences only—projects, brand kits, provider keys, and cloud data are untouched. Settings never contain API keys, and quality gates, scene validation, and provider-key protections cannot be disabled here.

## Optional account and cloud library

Open **Account & cloud library** to use Supabase Auth and manual cloud synchronization.

1. Create a Supabase project and run [`supabase/schema.sql`](supabase/schema.sql) in its SQL Editor.
2. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`) in the server `.env`, then restart.
3. Create an account or sign in. Email-confirmation behavior depends on the Supabase project.
4. Choose **Sync now**. Sync never runs silently in the background.

The schema enables owner-only RLS policies and least-privilege authenticated grants. CreVid synchronizes at most eight validated scene projects and 200 deletion tombstones—never videos, AI keys, or account passwords. Newest edits win, content ties are deterministic, and deletion wins an exact edit/delete timestamp tie.

**Cloud writes are not atomic and simultaneous editing can conflict.** After an error, verify both libraries and rerun sync. Browser-storage failures are reported; sign-out retains local projects. See **[cloud setup, RLS, conflict, and verification notes](docs/cloud-sync.md)**. Live Supabase Auth, migration, and RLS allow/deny tests still require the user’s project.

## What’s inside

- **Start here guide** — a six-step first-scene workflow, searchable inventory of all 24 capabilities with real action links, TikTok export/attribution help, and clear key/cost/storage guidance.
- **Motion chat** — typed prompts or one-click creative directions generate a timed scene. **Enhance** appends an editable, highlighted motion brief with Accept/Revert and no auto-send; the same shared compiler also directs server-side demo/live generation and earlier user history.
- **Separate chat workspaces** — horizontal chat tabs preserve each conversation’s messages, scene viewer, and per-chat video export, and keep unsent input while switching tabs; continuing a chat updates that workspace instead of duplicating it.
- **API Keys overview** — a dedicated sidebar/top-bar destination explains 0/1/+1 key requirements, distinguishes chat/JSON scene keys from speech/TTS narration keys, names provider choices, and links to each optional setup form.
- **Free-first provider setup** — local/free/trial/paid groups, plan-and-limit links, native Gemini and OpenAI-shaped adapters, custom wire controls, write-only key storage, connection tests, and disconnect controls.
- **Separate narration setup** — independent TTS credentials, provider compatibility controls, test/disconnect flows, and honest capability checks.
- **Three formats** — landscape motion spots, vertical 9:16 paper-cut shorts, and jointed paper-puppet shorts in 9:16 or 16:9, all deterministic and exportable.
- **Live SVG canvas** — deterministic animation with play/pause, exact seeking, beat navigation, speed, captions, restart, optional loop preview, fullscreen, and platform/safe-area guides.
- **Director toolset** — clickable quality inspection, caption design, reusable brand kits with embedded logos, and deterministic side-by-side A/B/C variants.
- **Workspace settings** — persisted director, playback, accessibility, safe-area, logo-upload, and export preferences with a confirmed preference-only reset.
- **Hard quality control** — schema validation on the server, a second validation in the browser, and a visible six-gate report with timestamped issues and suggested fixes.
- **Automatic repair** — an invalid live-AI result gets one grounded repair request; it is rejected if it still fails.
- **Scene library** — up to eight scenes and their conversations are saved in the current browser, with validated persistence and deletion tombstones.
- **Optional cloud sync** — Supabase Auth, owner-scoped queries/RLS schema, deterministic merge planning, and manual conflict/failure reporting.
- **Command palette** — `Ctrl/⌘ + K` reaches creation, settings, export, library, account, narration, quality, and help actions.
- **Local video export** — platform presets, MP4/WebM at 720p/1080p and 30/60 fps where supported, adjustable bitrate and size estimates, quality-checked aspect batches, progress, cancellation, optional captions/narration, and ratio-correct playable previews.
- **Portable backup** — download the complete scene JSON and its quality report separately.
- **Accessible playback** — keyboard names, visible focus, captions, reduced-motion defaults, and explicit user-initiated playback.
- **Responsive workspace** — desktop three-column studio, compact tablet layout, and a stacked mobile layout.

## The six quality gates

A scene only receives a passing score when every gate passes.

| Gate | What is enforced |
| --- | --- |
| **Timeline** | Format-specific runtimes (8–18 spot, 16–30 paper, 20–90 puppet), exact beat-duration math, no keyframe overruns, completed endings. |
| **Safe composition** | Actual rendered transforms, rotation-aware safe frames, valid path geometry, and text/text plus text/prop collision checks at keys, between them, and at exact spring extrema. |
| **Purposeful motion** | Visible openings, movement in every beat, intentional easing, and rendered visible-motion review that detects dead holds even when static keyframes are frequent. |
| **Legibility** | Minimum type size, concise copy, conservative text-width estimates, and surface-aware contrast of at least 4.5:1 sampled through transitions. |
| **Narration & captions** | Useful caption copy for every beat, captions enabled, at least 22px rendered size, and at least 4.5:1 text/highlight contrast against the actual caption backdrop. |
| **Render budget** | Format-specific deterministic vector element, keyframe, path, and joint-depth budgets; no external assets or scripts. |

The **CreVid Motion Standard** is an updated set of rules that refines animation ideas inspired by [Papermorph](https://github.com/DozenTwelve/Papermorph), adapted for CreVid’s deterministic scene format. The scene contract lives in [`shared/scene.ts`](shared/scene.ts), the reviewer in [`shared/quality.ts`](shared/quality.ts), and the live scene prompt in [`server/ai.ts`](server/ai.ts).

Automated review samples the same eased transforms used by the player and exporter at keyframes, dense transition times, and exact spring overshoot extrema. It checks transitional text collisions, contrast, camera framing, and visible motion rather than relying only on authoring keys. Player timecodes and beat labels support the full 90-second/12-beat puppet contract. Automated review does not replace a human director’s final creative review.

**Prompt Enhance** preserves the author’s original words and appends a concise, reviewable brief covering the creative explanation, format, runtime, entrances, the main action or benefit, follow-through, camera/composition, and the ending takeaway. The comparison highlights additions; **Accept** keeps the current editable text and **Revert** restores the original. Clicking **Enhance**, **Accept**, or **Revert** never auto-generates or duplicates the brief. Prompts are limited to 4,000 characters; when there is no room for the block, the compiler leaves the original prompt untouched instead of truncating it. Live-provider output still requires validation and creative review.

## Keyboard controls

| Action | Key |
| --- | --- |
| Command palette | `Ctrl/⌘ + K` |
| Shortcut guide | `?` |
| Send message | `Enter` |
| New line in composer | `Shift + Enter` |
| Close dialog | `Esc` |
| Play / pause (focused player) | `Space` |
| Seek backward / forward | `←` / `→` |
| Seek five seconds | `Shift + ←` / `Shift + →` |
| Restart | `Home` |
| Loop preview (focused player) | `L` |
| Captions | `C` |
| Slower / faster | `<` / `>` |
| Fullscreen | `F` |

## Project structure

```text
server/              Express API, provider/narration configuration, validation, security, and tests
shared/              Scene/stage contracts, built-in demo, paper-cut/puppet generators, and quality reviewer
src/
  components/        Player, export, account/narration/provider setup, and accessible dialogs
  lib/               Local persistence, sync planning/adapter, audio mixing, and video encoding
  App.tsx            Chat, workspace, library, account state, and command palette
  styles.css         Responsive CreVid visual system
scripts/             Cross-platform production server, desktop icons, and isolated launcher tests
docs/                Beginner, TikTok, production, artwork, and provider/narration/cloud guides
supabase/schema.sql  Optional owner-only cloud tables, grants, and RLS policies
public/assets/       Processed CreVid logo, mark, and desktop icon derivatives
```

## API

### `GET /api/health` and `GET /api/config`

Return service health, demo/live mode, public scene-provider details, public narration details, optional Supabase public configuration, rules version, and quality-gate count. Never returns scene/narration API keys or Supabase secrets. The Supabase publishable/anon key is public by design; RLS protects data.

### `PUT /api/provider`, `POST /api/provider/test`, `DELETE /api/provider`

Validate/save, test, or delete the scene-provider configuration. A blank key retains the existing key only when provider, base URL, and authentication destination are unchanged. Environment-managed configurations cannot be overwritten or deleted through the UI.

### `PUT /api/narration`, `POST /api/narration/test`, `DELETE /api/narration`

Validate/save, synthesize a short test with, or delete the **separate** narration configuration. A blank key follows the same destination-change protections as the scene provider.

### `POST /api/narration/generate`

Accepts `{ "scene": { ... } }`, revalidates all six gates, and returns one base64 audio clip per beat plus public provider/model metadata. Provider and timing failures are explicit. Supabase Auth/REST requests go directly from the browser to the configured Supabase origin; private service-role requests never pass through CreVid.

### `POST /api/chat`

```json
{
  "message": "Create a 12-second product launch for a creative app",
  "history": []
}
```

Returns `{ reply, scene, quality, mode }`. Live results are schema-checked and quality-checked before this response is sent.

### `POST /api/quality`

```json
{ "scene": { "version": 1 } }
```

Replace the example with a complete scene. Returns a fresh report, or `422` when a gate fails.

## Verify

```bash
npm run check
```

This runs unit/integration tests, TypeScript validation, production build, and dependency audit. Coverage includes demo variations, malformed scenes, quality gates, provider authorization/request formats, JSON repairs, local key storage/non-disclosure, narration adapters, PCM mixing and bounded tempo draining, audio packet timing, codec/settings selection, cumulative frame timestamps, WebM duration finalization, cloud-config secret rejection, CSP scope, sync conflicts/tombstones/limits, mocked owner-scoped Supabase writes, workspace project continuation/limits, payload sanitization, production-safe lazy-chunk filenames, deterministic caption timing/readability, inspectable issue locations, brand-kit persistence and transforms, embedded-logo schema/layout safety, all-format variants, aspect conversion, export presets/size estimates, custom encoder bitrate propagation, and validated/versioned Settings defaults, persistence, malformed storage, and unavailable/throwing storage. Beginner-guide coverage checks the complete feature inventory, real destinations, passing starter, accurate caption/license/cost wording, synchronized written guides, MIT package metadata, and the cross-platform production launcher. Desktop-launcher coverage checks OS-specific shortcut generation, path quoting, icon signatures, loopback/environment enforcement, browser-command failures, health-contract validation, real isolated start/reuse/stop, port-conflict handling, and stale-PID protection.

Browser verification is a separate release check. For this milestone, production Chromium checks covered independent two-chat workspaces, same-chat continuation, draft restoration, per-tab export selection, generation/quality-response isolation, scene-versus-narration key guidance in the overview and both setup forms, the CreVid Motion Standard rename, the Papermorph GitHub attribution link, and 390px mobile/dialog overflow, plus the account/narration/export dialogs, mocked Supabase Auth/REST upload/download/delete/outage flows, real narrated 720p30 and silent 1080p60 WebM downloads, displayed 360/720 frame-count assertions, metadata, seeking, chronological frames, full muted playback, clean endings, and decoded Opus alignment. Displayed/internal counts are not independent encoded-bitstream counts; `ffprobe` and `ffmpeg` were unavailable. **No real scene-provider, narration-provider, or Supabase request has succeeded.** Real account/model/provider/RLS validation remains a user-side release step.

The director-tools release check also passed desktop and 390px mobile Chromium with no browser errors, external requests, or horizontal overflow. It covered prompt Accept/Revert, every safe-area overlay, exact reduced-motion inspection transforms, compact variant timing, caption/brand application, real PNG logo upload and SVG rejection, saved-project reload, and single/batch/mobile WebM exports. Decoded logo-bearing landscape and portrait frames were visually inspected; both batch files were exactly 12.0s at 1280×720 and 720×1280 with ratio-correct preview boxes and individual downloads.

The post-Settings production check passed **144/144 automated tests**, TypeScript, the Vite build, and the dependency audit. Desktop and 390px mobile Chromium verified every Settings preference, reload persistence, real prompt/variant/player/logo/export consumers, manual overrides, preference-only reset, OS reduced-motion precedence, and zero horizontal overflow, browser errors, or external requests. The complete director-tools and legacy motion-direction desktop/mobile suites were then rerun successfully against the same production build, including real single, batch, landscape, portrait, and mobile WebM exports; decoded opening/middle/ending frames were visually reviewed. No real external provider was exercised.

The beginner-guide and production-launcher release passed **150/150 automated tests**, TypeScript, the Vite build, and the dependency audit with zero vulnerabilities. Production Chromium verified the six-step starter through a real passing Demo generation, all 24 searchable feature entries and real action links, tab scroll reset, TikTok preset values, exact caption copying, key/storage guidance, and 390px/320px layouts without overflow, browser errors, or external requests. Settings, director-tools, legacy motion-direction, workspace-isolation, and layout-persistence regressions also passed, including real video exports. A regression confirmed that hidden Settings playback stays paused and autoplay applies only to a newly created player. The cross-platform `npm start` launcher was smoke-tested on Node 22 for health/config, built HTML/JS, CSP headers, and a real 403 unknown-Host rejection. The reference systemd/Caddy configuration still requires target-host validation; no real external provider or TikTok post was exercised.

The desktop-shortcut milestone passed **176/176 automated tests**, TypeScript, the production build, and zero dependency vulnerabilities. The actual Linux setup command and generated Start/Stop entries passed an isolated start, health/page check, mock-browser launch, and clean stop with no provider files created. Integration tests also covered reuse, foreign-port protection, and stale-PID safety. macOS and Windows shortcut generation was fixture/mock-tested on Linux; native Finder/Launch Services and Windows PowerShell/COM/browser behavior still require target-OS validation. No signed customer installer was produced.

## Deployment notes

- Use a **Node server**, not static-only hosting; generation, provider/narration setup, and quality routes require Express.
- Run `npm ci`, `npm run build`, then `npm start` on Node 22+.
- For a personal local installation, set `HOST=127.0.0.1`. Use the in-app connection forms or the variables in `.env.example`.
- The client uses relative URLs for CreVid. Host and same-origin checks protect provider routes. Vite permits `.e2b.app` preview hosts; production CSP allows the same preview frame origin and only the validated Supabase connection origin. `blob:` media is permitted only for local exported-video preview.
- Video export uses Canvas, WebCodecs, SoundTouch, and lazy-loaded local muxer modules; no FFmpeg binary, media server, third-party rendering API, WASM evaluation, or CSP `unsafe-eval` exception is required.
- Do not enter real keys through a shared preview or tunnel. Add authentication, persistent storage, and provider rate limiting before exposing saved keys to public users. Host/same-origin guards and optional Supabase Auth are not public multi-user authorization for every route.

## Current limits

- Desktop icons need Node 22 and one-time setup on each computer/OS. They are local unsigned launchers, not zero-setup signed customer installers or auto-updaters.
- Demo generation is rule-based and local; live generation requires your own compatible provider key or local model server.
- Paper-cut shorts (the flat format) are vector sheets with offset shadows—no characters, textures, torn edges, music, sound effects, or camera moves. Vertical output is 9:16 only.
- Paper-puppet shorts use jointed vector cut-outs and local sprites. The demo clamps to 24–48 seconds; there is no music/SFX pipeline, so output is silent unless narration is synthesized separately.
- Provider compatibility is based on current documentation and mock-provider tests; real account/model access must be verified with your own key.
- Video export is browser-dependent. Codec support varies and frame-by-frame encoding can take longer than the scene. A format option becoming visible is not a guarantee that every codec/setting works.
- Narration requires a separate TTS credential and suitable audio decoder/encoder support. AI speech can be unnatural or inaccurate; human review is still required.
- Cloud sync is manual and non-atomic, with eight-project/200-tombstone limits and last-write-wins conflict semantics. It is not a real-time collaborative editor or a video backup.
- Automated quality review supports final human review rather than replacing it.
- Social publishing is manual. CreVid downloads video files but does not connect to TikTok, post, schedule, or store TikTok credentials; safe-area overlays are preview-only.
- Brand logos are bounded raster watermarks with automatic caption-aware placement, not arbitrary/animated logo rigs. Browser storage quota can prevent a kit or scene edit from saving; CreVid reports that failure instead of claiming persistence.

## References and licenses

The CreVid logo was supplied in Google Drive and processed for transparent use in `public/assets/`. The Raycast video was used only as UI inspiration and is not redistributed. The CreVid Motion Standard refines general animation ideas inspired by [Papermorph](https://github.com/DozenTwelve/Papermorph); its supplied reference archive and the downloaded video are intentionally excluded from Git.

Application code is available under the [MIT License](LICENSE), with no CreVid license fee. Optional external providers, infrastructure, music, and other assets can have separate costs and terms. Inter is distributed under the SIL Open Font License, Lucide under ISC, React/Express/Zod/Supabase JS and the MP4/WebM muxers under MIT, and SoundTouch Core under MPL-2.0. See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and [`licenses/`](licenses/) for notices.
