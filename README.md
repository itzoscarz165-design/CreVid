# CreVid Studio

**Describe an idea. Direct a scene. Pass the quality bar.**

CreVid Studio is a keyboard-first AI motion chatbot with a dark, Raycast-inspired workspace and the supplied CreVid Studio identity. It turns a prompt into a deterministic, timed SVG scene, plays it in a live canvas, and enforces six animation quality gates before showing a passing result.

**React 19 · TypeScript · Node 22 · Express · Zod · SVG**

![CreVid Studio motion chat and live quality-controlled canvas](docs/studio.webp)

## Run it

Requires **Node.js 22 or newer**.

```bash
npm install
npm run dev
```

- Web app: `http://localhost:5173`
- API: `http://localhost:3001`
- No API key is required for the built-in demo director.

For a production build:

```bash
npm run build
npm start
```

The production server listens on `http://localhost:3000` and serves both the built client and the API. Set `PORT` to use another port.

## Connect an AI API key

The app works immediately in **Demo mode**. Demo mode uses deterministic, local storyboards—it is not a live language model.

To enable live generation, copy the environment template and add an OpenAI-compatible provider:

```bash
cp .env.example .env
```

```dotenv
OPENAI_API_KEY=your_server_side_key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

Restart `npm run dev`. The header changes from **Demo mode** to the configured model name.

The provider must support the Chat Completions endpoint and JSON object response mode:

```text
POST {OPENAI_BASE_URL}/chat/completions
```

**Key safety:** the key is read only by the Express server. React calls relative `/api` routes; the key is never included in client code, browser storage, logs, or Git. Provider failures are shown honestly and never silently replaced with a demo result.

## What’s inside

- **Motion chat** — typed prompts or one-click creative directions generate a new three-beat scene.
- **Live SVG canvas** — deterministic animation with play/pause, seeking, beat navigation, speed, captions, restart, and fullscreen.
- **Hard quality control** — schema validation on the server, a second validation in the browser, and a visible six-gate report.
- **Automatic repair** — an invalid live-AI result gets one grounded repair request; it is rejected if it still fails.
- **Scene library** — up to eight scenes and their conversations are saved in the current browser.
- **Command palette** — `Ctrl/⌘ + K` reaches creation, export, library, quality, and help actions.
- **Portable export** — download the complete scene JSON and its quality report.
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
server/              Express API, live provider, validation, and tests
shared/              Scene schema, demo director, motion math, and quality reviewer
src/
  components/        SVG player, quality report, and accessible dialogs
  lib/               Local project storage and JSON export
  App.tsx            Chat, workspace, library, and command palette
  styles.css         Responsive CreVid visual system
public/assets/       Processed CreVid logo and mark
docs/                README artwork
```

## API

### `GET /api/health` and `GET /api/config`

Return service health, demo/live mode, the public model name, rules version, and quality-gate count. Never returns the API key.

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

This runs the unit/integration tests, TypeScript validation, production build, and dependency audit. Tests cover demo variations, malformed scenes, blank openings, dead holds, unsafe rotation and path bounds, text/prop collisions, surface contrast, render budgets, provider authorization, and the live-AI repair pass.

## Deployment notes

- Use a **Node server**, not static-only hosting; generation and quality routes require Express.
- Run `npm ci`, `npm run build`, then `npm start` on Node 22+.
- Set `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, and optionally `PORT` in the host’s secret environment settings.
- The client uses relative URLs. Vite permits `.e2b.app` preview hosts, and the production CSP allows the same preview frame origin.
- Add authentication, persistent storage, and provider rate limiting before exposing a paid key to public users.

## Current limits

- Demo generation is rule-based and local; live generation requires your provider key.
- Export is scene **JSON**, not MP4. The app does not synthesize narration audio or render video files.
- Captions are on-screen text paired with each beat; they are not an audio transcription service.
- Projects are local to one browser, with no accounts or cloud synchronization.
- Automated quality review supports final human review rather than replacing it.

## References and licenses

The CreVid logo was supplied in Google Drive and processed for transparent use in `public/assets/`. The Raycast video was used only as UI inspiration and is not redistributed. The supplied Papermorph ZIP informed the animation and review rules; its reference archive and the downloaded video are intentionally excluded from Git.

Application code is available under the [MIT License](LICENSE). Inter is distributed under the SIL Open Font License, and Lucide under the ISC License. See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and [`licenses/`](licenses/) for notices.
