# CreVid Studio — Start here

This is the beginner manual for the complete studio. The same guide is available inside the app through **Start here** on the welcome screen, sidebar, top bar, Settings, or command palette.

**Start with 0 API keys.** Demo generation, prompt enhancement, quality review, captions, brand kits, logos, variants, local projects, JSON export, and silent video export need no provider key or account.

CreVid is **free and open source under the MIT License**. Optional live scene AI, narration, Supabase/cloud services, and other third-party services can have separate prices and terms.

## Open CreVid from a desktop icon

On your own Windows, macOS, or Linux computer, install **Node.js 22 or newer**, open a terminal in the CreVid project folder, and run this **once**:

```bash
npm ci
npm run desktop
```

Then close the terminal and double-click **CreVid Studio**. It starts the local app if needed and opens your browser automatically. Use **Stop CreVid Studio** when you want to stop a server started by the icon; merely closing the browser leaves it running. Subsequent starts need no terminal, download, or API key.

The icon always uses a loopback-only address for local safety. Create it separately on each computer/operating system, and rerun `npm run desktop` after moving or updating the project. These are local shortcuts, not signed customer installers. See the [README desktop instructions](../README.md#desktop-icons-recommended-for-local-use) and [production runbook](production.md#desktop-icon-launcher) for ports, logs, updates, and troubleshooting.

## 1. Make your first scene

1. Open **Start here → Quick start** and choose **Use this starter prompt**, or type your own idea in **Motion chat**.
2. The starter is only loaded—not sent. Review it and press **Enter** or **Send message**:

   ```text
   Create a 12-second animation about CreVid Studio
   ```

3. Wait for the scene. In **Demo mode**, CreVid builds a deterministic local storyboard. In **Live mode**, it uses the scene provider you configured.
4. Watch the **Live Canvas**. The quality panel must show all six gates passing.
5. Open **Export video**, choose your settings, render locally, watch the encoded preview, and download the file.

A useful prompt names:

- **Subject:** what or who the video is about.
- **Duration:** for example, 12 seconds.
- **Format/style:** motion spot, paper-cut, or paper puppet.
- **Aspect:** 16:9 landscape or 9:16 vertical.
- **Action and ending:** what changes and how the video resolves.

### Known starting points

| Goal | Prompt or welcome card |
| --- | --- |
| Simple landscape demo | `Create a 12-second animation about CreVid Studio` |
| Product launch | Choose **Launch a product**, or `Create a 12-second product launch for a creative app` |
| Vertical paper-cut | `Make a 20-second paper-cut short about a fox crossing a wall` |
| Landscape puppet | Choose **Paper puppet** |
| Vertical puppet | Choose **Puppet vertical** |

These are starting points, not a guarantee for every edit. Always read the fresh quality report. Some aspect conversions can fail composition review; CreVid skips failed batch variants rather than hiding the problem.

## 2. Understand Demo and Live mode

| Mode | What happens | Credential |
| --- | --- | --- |
| **Demo** | Deterministic, rule-based local storyboards. It is not a live language model. | None |
| **Live** | Your prompt and permitted history go to the selected scene provider through native Gemini GenerateContent or an OpenAI-shaped API. Results are schema- and quality-checked, with at most one grounded repair. | One compatible chat/text + JSON key; local Ollama can be keyless. Free/trial terms vary and charges may apply |

A live failure is shown honestly. CreVid does not silently replace it with a demo result or switch to a paid provider. Local and free-tier presets are listed first, but their labels are not guarantees for your account or model. See [provider compatibility and free-option guidance](providers.md) before choosing a model.

## 3. Complete feature map

### Create and organize

| Feature | Where | What to know |
| --- | --- | --- |
| **Motion chat** | Left panel | Type a prompt or choose a welcome card. Enter sends; Shift+Enter adds a line. |
| **Prompt Enhance** | Composer → **Enhance** | Appends editable direction. Review the diff, then **Accept** or **Revert**. It never auto-generates. |
| **Three formats** | Welcome cards or prompt | Landscape motion spots, vertical paper-cut shorts, and paper-puppet shorts in 9:16 or 16:9. |
| **Separate chats** | Tabs above the studio | Up to eight chats retain messages, scene, unsent input, and export selection. Continuing updates the same chat. |
| **Command palette** | Top bar or Ctrl/⌘+K | Search for tools, export, Settings, connections, library, quality, and help. |
| **Scene library** | Sidebar | Reopen or delete local projects. Export video/JSON separately for portable backups. |

### Direct and review

| Feature | Where | What to know |
| --- | --- | --- |
| **Live player** | Live Canvas | Play/pause, exact seek, beat tabs, restart, speed, loop, captions, and fullscreen. |
| **Quality inspection** | Quality panel | Six gates are always enforced. Click an issue to seek to its timestamp and highlight the element. |
| **Caption designer** | Director toolbar | Font, size, position, colors, background, and deterministic word highlighting; shared by player and exporter. |
| **Brand kits** | Director toolbar | Save/reapply palettes, typography, captions, motion personality, and wordmarks. Up to 12 local kits. |
| **Image logos** | Brand kits → Logo | Local PNG/JPEG/WebP up to 3 MB. Bounded embedded raster data; no SVG, scripts, or remote assets. Caption-aware safe placement. |
| **A/B/C variants** | Director toolbar | Compare current, Bold, and Calm deterministic local interpretations. Only passing variants can be kept. |
| **Safe-area guides** | Player guide menu or Settings | Title/caption-safe and approximate platform interfaces. **Preview only—never encoded.** |
| **Quality standards** | Shield icon or Settings | Explains the six gates and can re-run review on the current scene. |

### Export and publish

| Feature | Where | What to know |
| --- | --- | --- |
| **MP4/WebM export** | **Export video** | Local frame-by-frame WebCodecs rendering; platform presets or custom format, resolution, fps, and bitrate. |
| **Captions in export** | Export checkbox | Burns in the current validated caption design. Player captions can also be toggled without changing the saved default. |
| **Optional narration** | Export checkbox | Requires a separately configured TTS provider. Only approved beat captions are sent; AI voice disclosure is shown. |
| **Aspect batches** | Export → Batch aspect ratios | Independently reviews 16:9 and 9:16. Failed variants are skipped; passing scenes are uniformly letterboxed, not cropped. |
| **Progress and cancellation** | Export dialog | Keep the tab visible. Cancellation stops the queue without changing the scene. |
| **Preview and download** | Export completion | Watch the actual encoded file before downloading. Single files also download automatically; batch files use individual links. |
| **TikTok preset** | Export → Platform preset | Selects 9:16, 1080p, 30 fps, 8 Mbps, and MP4 when supported. Download and upload manually; CreVid does not post. |
| **JSON + report** | Export → JSON + report | Portable scene/quality data, separate from the video. |

See the [TikTok workflow](tiktok.md) for the complete publishing checklist and attribution caption.

### Connect and customize

| Feature | Where | What to know |
| --- | --- | --- |
| **API key guide** | Sidebar/top bar → API keys | Explains 0/1/+1 requirements and keeps scene, narration, and cloud credentials separate. |
| **Live scene AI** | API keys → Scene generation | One compatible chat/text + JSON provider; keyless local Ollama excepted. Local/free options appear first, trials are labeled, and tests can consume quota or incur charges. |
| **AI narration** | API keys → Narration | A separate speech/TTS key or keyless loopback gateway. Free-first Gemini and paid options are labeled; scene access does not guarantee speech access. See the [narration guide](narration.md). |
| **Local storage** | This browser | Projects, drafts, kits, UI choices, and Settings. Clearing site data can erase them. |
| **Account & cloud** | API keys → Account & cloud | Optional Supabase sign-in and **manual** scene-project sync. No videos or AI keys; writes are not atomic. |
| **Settings** | Sidebar/top bar | Persisted director, playback, accessibility, guide, logo, and export defaults. Reset affects preferences only. |
| **Keyboard reference** | Press `?` | Workspace and focused-player shortcuts. |
| **Responsive layout** | Panel-edge/top-bar controls | Minimize/expand navigation, chat, and canvas; restore from rails. Choices are remembered. |

## 4. Player and keyboard controls

Focus the player before using its single-key controls.

| Action | Key |
| --- | --- |
| Command palette | Ctrl/⌘+K |
| Shortcut reference | `?` |
| Send message | Enter |
| New line | Shift+Enter |
| Close dialog | Esc |
| Play/pause | Space |
| Seek backward/forward | Left/Right arrow |
| Seek five seconds | Shift+Left/Right arrow |
| Restart | Home |
| Loop | L |
| Captions | C |
| Slower/faster | `<` / `>` |
| Fullscreen | F |

Operating-system **reduced motion** always takes precedence over autoplay. The additional **Settings → Reduce motion** option can request less motion too.

## 5. What the six quality gates mean

1. **Timeline:** valid runtime, exact beat math, no keyframe overruns, completed ending.
2. **Safe composition:** rendered elements remain in safe frames without sampled text/prop collisions.
3. **Purposeful motion:** visible openings, intentional easing, movement, and no dead holds.
4. **Legibility:** minimum type size, concise copy, and surface-aware contrast of at least 4.5:1.
5. **Narration & captions:** useful caption copy, enabled captions, readable size, and contrast.
6. **Render budget:** format-specific element, path, keyframe, and joint-depth limits.

A high score does not replace your creative review. Watch the whole scene and the actual exported video.

## 6. Export settings in plain language

- **MP4:** usually the best choice for social upload when this browser supports H.264 encoding.
- **WebM:** useful where supported, but do not assume every social platform accepts it.
- **720p/1080p:** export resolution on the short side. Vertical 1080p is 1080×1920; landscape 1080p is 1920×1080.
- **30/60 fps:** frames per second. Higher fps increases rendering work and usually file size.
- **Bitrate:** target encoder data rate in Mbps. The MB display is an estimate, not a guarantee.
- **Aspect batch:** two independently reviewed conversions, not a crop and not an automatic social upload.
- **Silent export:** no narration request and no provider key.
- **Narrated export:** uses your separate TTS configuration and may cost money.

No FFmpeg installation or external rendering service is required. A current Chromium browser with WebCodecs is recommended; actual codec support is checked in the dialog.

## 7. Settings that are easy to miss

Open **Settings** to control:

- Prompt-addition highlighting and split/stacked comparison.
- Compact variant preview timestamp.
- Whether a newly uploaded logo starts enabled.
- Autoplay, loop, playback speed, captions, reduced motion, and default safe-area guide.
- Export format, resolution, fps, recommended/custom bitrate, captions, and two-aspect batch selection.

Changes save under `crevid:settings:v1` in this browser. Manual player and export-dialog controls remain temporary and do not rewrite saved defaults. Autoplay applies to newly created players/scenes; opening Settings pauses hidden playback and returning does not auto-resume the current scene. **Reset preferences** does not delete projects, brand kits, provider keys, or cloud data.

## 8. Keys, prices, and your data

| Capability | Needs | Data/cost behavior |
| --- | --- | --- |
| Demo, director tools, silent export, JSON | **0 keys** | Local processing; no provider charge |
| Live scene generation | **1 scene key**, or keyless local Ollama | Prompt/history go to your provider. Free tiers and trials have eligibility/limits; paid usage may apply |
| AI narration | **+1 separate TTS key**, or keyless loopback gateway | Approved beat captions go to your speech provider; free quotas vary and charges may apply |
| Cloud library | **Optional Supabase + account** | Manual scene-project/tombstone sync; no videos or AI keys |

- Browser projects, drafts, kits, and Settings are origin/profile-specific. Changing host, port, scheme, or browser profile can make existing local work appear missing.
- UI-saved provider configuration lives on the server in Git-ignored `.crevid/` files. Keys are not returned to the browser or committed to Git; those local files are **not encrypted at rest**.
- Exported videos/JSON are downloads, not automatic library backups.
- Supabase sync is manual and not an atomic backup.
- Never use a Supabase service-role/secret key in CreVid.

## 9. If something seems wrong

- **No video encoder:** use a current Chromium browser and check the Export support message. JSON export still works.
- **MP4 unavailable:** try another current browser. Do not assume a WebM fallback will be accepted by TikTok.
- **Quality failed:** read the issue, click it to inspect the exact frame, edit the scene/prompt, and re-run review. Do not bypass the gate.
- **Live AI failed:** verify the exact model, API shape, JSON capability, base URL, key, reasoning/temperature rules, and plan quota in the provider dashboard. For a custom gateway, check the wire-compatibility fields. Demo and paid providers are not silent fallbacks.
- **Narration unavailable:** check the separate TTS model, voice, WAV/audio format, account quota, and [narration provider guide](narration.md), or use silent export.
- **Projects disappeared:** check that you use the same browser profile and exact app origin; clearing site data removes local work.
- **Host/origin rejected:** see [the production runbook](production.md#troubleshooting).
- **A feature is unclear:** open **Start here → All features** and search for it.

## License

CreVid Studio is available under the [MIT License](../LICENSE). Third-party components and their notices are listed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). Optional external services have their own terms and prices.
