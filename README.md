# CreVid Studio

**Describe an idea. Direct a scene. Pass the quality bar.**

CreVid Studio is a keyboard-first AI motion chatbot with a dark, Raycast-inspired workspace and the supplied CreVid Studio identity. It turns a prompt into a deterministic, timed SVG scene, plays it in a live canvas, enforces six animation quality gates, and exports a real local MP4 or WebM video.

**React 19 · TypeScript · Node 22 · Express · Zod · SVG · Canvas · WebCodecs**

![CreVid Studio motion chat and live quality-controlled canvas](docs/studio.webp)

## Run it

Requires **Node.js 22 or newer** and a current browser with WebCodecs `VideoEncoder`/`VideoFrame` support for video export. H.264 and VP8/VP9 codec availability is checked before rendering. No FFmpeg installation or external rendering service is required.

```bash
npm ci
npm run dev
```

- Web app: `http://localhost:5173`
- API: `http://localhost:3001`
- No API key is required for the built-in demo director.

For a local-only installation, copy `.env.example` to `.env` and keep `HOST=127.0.0.1`. This limits both servers to your PC. The default host remains `0.0.0.0` for compatible development previews; do not enter a real key through a shared preview or tunnel.

For a production build:

```bash
npm run build
npm start
```

The production server serves both the built client and the API on port `3000` by default. Set `HOST=127.0.0.1` for a local-only server and `PORT` to use another port.

## Connect an AI API key

The app works immediately in **Demo mode**. Demo mode uses deterministic, local storyboards—it is not a live language model.

For live generation, open **AI Connection** from the header or command palette:

1. Choose a provider preset or **Custom OpenAI-compatible**.
2. Confirm the base URL and exact model ID available to your key.
3. Enter your own API key. Local Ollama servers can leave it blank.
4. Choose **Save & test** or **Save without testing**. The test sends one small JSON request and may incur a provider charge.

The header changes from **Demo mode** to the configured model name. Leave the key field blank on later visits to retain the saved key, enter a new key to replace it, or disconnect to delete it.

See **[AI provider compatibility](docs/providers.md)** for the currently documented options, endpoint differences, native APIs that need adapters, and security notes. Supported presets include OpenAI, OpenRouter, Groq, DeepSeek, Mistral, Gemini, Ollama, Azure OpenAI, and custom compatible gateways. Model availability and JSON support vary; the connection test checks your specific configuration.

**Key safety:** after setup, the key is read only by the Express server. UI-saved settings live in the Git-ignored `.crevid/provider.json` on the server machine with owner-only file permissions where supported; the file is not encrypted at rest. The API never returns the key, and CreVid never writes it to browser storage, client code, logs, or Git. Remote providers require HTTPS. Environment variables in `.env` remain available for advanced setups and take precedence over UI-saved settings. Provider failures are shown honestly and never silently replaced with a demo result.

## Export a real video

Open **Export video** from the studio header or command palette. Choose **MP4** at 720p/1080p and 30/60 fps, or **WebM** at 720p30, and whether to burn in captions. CreVid revalidates the scene and all six quality gates, draws discrete frames to a local canvas, and encodes them with WebCodecs. Pure-JavaScript muxers package the encoded chunks as H.264 MP4 or VP8/VP9 WebM with explicit frame timestamps.

- Rendering is **frame-by-frame, not real-time capture**. It may take longer than the scene; keep the tab visible. The dialog shows encoder stages, progress, and cancellation.
- The finished file downloads automatically and appears in a built-in preview. **Download again** remains available in the dialog.
- MP4 uses Fast Start metadata. WebM finalization includes the last frame’s display interval so its duration matches the timeline.
- Video is silent. Captions are optional on-screen text; CreVid does not synthesize narration audio.
- Format and codec availability depends on the browser. Missing WebCodecs support disables video honestly; codec rejection and encoder failures are reported without a partial download. Scene JSON export remains available.
- Video rendering stays in the browser. No footage, scene data, or API key is uploaded to a rendering service.

## What’s inside

- **Motion chat** — typed prompts or one-click creative directions generate a new three-beat scene.
- **Local provider setup** — provider presets, write-only key storage, connection tests, and disconnect controls.
- **Live SVG canvas** — deterministic animation with play/pause, seeking, beat navigation, speed, captions, restart, and fullscreen.
- **Hard quality control** — schema validation on the server, a second validation in the browser, and a visible six-gate report.
- **Automatic repair** — an invalid live-AI result gets one grounded repair request; it is rejected if it still fails.
- **Scene library** — up to eight scenes and their conversations are saved in the current browser.
- **Command palette** — `Ctrl/⌘ + K` reaches creation, export, library, quality, and help actions.
- **Local video export** — encode real frame-exact MP4 files at 720p/1080p and 30/60 fps, plus WebM at 720p30, with progress, cancellation, optional captions, and a playable preview.
- **Portable backup** — download the complete scene JSON and its quality report separately.
- **Accessible playback** — keyboard names, visible focus, captions, reduced-motion defaults, and explicit user-initiated playback.
- **Responsive workspace** — desktop three-column studio, compact tablet layout, and a stacked mobile layout.

## The six quality gates

A scene only receives a passing score when every gate passes.

| Gate | What is enforced |
| --- | --- |
| **Timeline** | 8–18 second runtime, exact beat-duration math, no keyframe overruns, completed endings. |
| **Safe composition** | Actual transformed bounds, rotation-aware safe frames, valid path geometry, text/text and text/prop collision checks. |
| **Purposeful motion** | Visible openings, movement in every beat, intentional easing, no excessive dead holds. |
| **Legibility** | Minimum type size, concise copy, conservative text-width estimates, and surface-aware contrast of at least 4.5:1. |
| **Narration & captions** | Useful caption copy for every beat and captions enabled. |
| **Render budget** | Deterministic vectors, at most eight elements and 56 keyframes per beat, limited path repaints, no external assets or scripts. |

The rules are adapted from the supplied Papermorph kit’s core direction: **alive, composed, true, and smooth**. The scene contract lives in [`shared/scene.ts`](shared/scene.ts), the reviewer in [`shared/quality.ts`](shared/quality.ts), and the live director prompt in [`server/ai.ts`](server/ai.ts).

Automated review samples transformed frames and checks the scene structure. It does not replace a human director’s final creative review.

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
| Captions | `C` |
| Slower / faster | `<` / `>` |
| Fullscreen | `F` |

## Project structure

```text
server/              Express API, provider configuration, validation, security, and tests
shared/              Scene schema, provider presets, demo director, motion math, and quality reviewer
src/
  components/        SVG player, video export, quality report, provider setup, and accessible dialogs
  lib/               Local project storage, JSON backup, canvas rendering, and video encoding
  App.tsx            Chat, workspace, library, and command palette
  styles.css         Responsive CreVid visual system
public/assets/       Processed CreVid logo and mark
docs/                README artwork and provider compatibility guide
```

## API

### `GET /api/health` and `GET /api/config`

Return service health, demo/live mode, public provider details, rules version, and quality-gate count. Never returns the API key.

### `PUT /api/provider`

Validate and save a local provider configuration. A blank key retains the existing key only when the provider, base URL, and authentication destination are unchanged. Environment-managed configurations cannot be overwritten.

### `POST /api/provider/test`

Test a draft or retained-key configuration with one small JSON-mode completion request. This route does not save the draft.

### `DELETE /api/provider`

Delete the UI-saved local configuration and return to Demo mode. Environment-managed configurations cannot be deleted through the UI.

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

This runs the unit/integration tests, TypeScript validation, production build, and dependency audit. Tests cover demo variations, malformed scenes, animation quality gates, provider authorization and request formats, JSON repairs, local key storage and non-disclosure, key replacement, corrupt-config recovery, keyless loopback providers, environment precedence, redaction, local host/origin protections, codec selection, cumulative frame timestamps, WebM duration finalization, and export-quality validation.

Production-browser verification is a separate release check: encode and play real MP4/WebM downloads; verify exact duration, container signatures, dimensions, chronological frames, and optional captions; and exercise download-again, cancellation, unsupported-codec behavior, and responsive layouts. A success toast or finite metadata alone is not sufficient.

## Deployment notes

- Use a **Node server**, not static-only hosting; generation, provider setup, and quality routes require Express.
- Run `npm ci`, `npm run build`, then `npm start` on Node 22+.
- For a personal local installation, set `HOST=127.0.0.1`. Use the in-app connection form or set `OPENAI_API_KEY`, `OPENAI_BASE_URL`, and `OPENAI_MODEL` in `.env`.
- The client uses relative URLs. Host and same-origin checks protect provider routes. Vite permits `.e2b.app` preview hosts, and the production CSP allows the same preview frame origin for development previews. The CSP permits `blob:` media only for the local exported-video preview.
- Video export uses Canvas, WebCodecs, and lazy-loaded local muxer modules; no FFmpeg binary, media server, third-party rendering API, WASM evaluation, or CSP `unsafe-eval` exception is required.
- Do not enter a real key through a shared preview or tunnel. Add authentication, persistent storage, and provider rate limiting before exposing any saved key to public users.

## Current limits

- Demo generation is rule-based and local; live generation requires your own compatible provider key or a local model server.
- Provider compatibility is based on current documentation and mock-provider tests; real account/model access must be verified with your own key.
- Video export is silent and browser-dependent. WebCodecs codec support varies; frame-by-frame encoding can take longer than the scene, so keep the tab visible. WebM is currently offered at 720p30, while MP4 supports 720p/1080p at 30/60 fps.
- The app does not synthesize narration audio. Captions are optional burned-in text paired with each beat, not an audio transcription service.
- Projects are local to one browser, with no accounts or cloud synchronization.
- Automated quality review supports final human review rather than replacing it.

## References and licenses

The CreVid logo was supplied in Google Drive and processed for transparent use in `public/assets/`. The Raycast video was used only as UI inspiration and is not redistributed. The supplied Papermorph ZIP informed the animation and review rules; its reference archive and the downloaded video are intentionally excluded from Git.

Application code is available under the [MIT License](LICENSE). Inter is distributed under the SIL Open Font License, Lucide under the ISC License, and the MP4/WebM muxers under the MIT License. See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and [`licenses/`](licenses/) for notices.
