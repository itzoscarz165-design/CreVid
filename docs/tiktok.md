# Create and publish a CreVid video on TikTok

CreVid renders and downloads a real video file. **It does not connect to TikTok, post, schedule, or store TikTok credentials.** You review the file and publish it manually in your own TikTok account.

The in-app version is **Start here → Export & TikTok**.

## 1. Choose one clear idea

For a first upload, use one subject, one main action, and one resolved ending. A simple starting prompt is:

```text
Make a 20-second 9:16 vertical paper-cut short about a fox crossing a wall
```

Or choose **Paper-cut short** / **Puppet vertical** on the welcome screen. Demo mode needs **0 API keys**. Live scene generation and narration are optional and can have provider charges.

Authoring vertically usually gives a better full-frame result than converting a landscape composition. Aspect batches preserve the whole composition with uniform letterboxing; they do not intelligently crop or redesign it.

## 2. Direct and review the scene

1. Optionally choose **Enhance**, review the added direction, then **Accept** or **Revert**. Enhance does not auto-generate.
2. Send the prompt and wait for the scene.
3. Watch the entire Live Canvas. Check the opening hook, main action, caption readability, and ending.
4. Open **Caption designer** if you want to change font, size, position, colors, background, or word highlighting.
5. Optionally use **Brand kits** for reusable styles and a bounded PNG/JPEG/WebP logo.
6. Select the player's **TikTok** safe-area guide to approximate interface space. The guide is **preview-only and never encoded**. Platform interfaces change, so also inspect the actual export.
7. Read the six-gate quality report. Select any issue to inspect its exact timestamp, make changes, and re-run review.

## 3. Export the file

1. Open **Export video**.
2. Choose **Platform preset → TikTok**.
3. CreVid's preset selects:
   - **9:16** aspect ratio
   - **1080 × 1920** at 1080p
   - **30 fps**
   - **8 Mbps** target bitrate
   - **MP4** when supported by the browser
4. Choose whether to burn in the current caption design.
5. Leave narration off for a silent video, or configure a separate TTS provider first. Narration may cost money and is identified as AI-generated in the completion dialog.
6. Start the export and keep the tab visible. Rendering is frame-by-frame, not real-time capture.
7. When rendering finishes, play the **entire built-in preview** before downloading.

For social upload, use **MP4** where possible. If MP4 encoding is unavailable, try a current Chromium browser rather than assuming a WebM fallback will be accepted by TikTok. CreVid reports actual browser/codec support; it does not guarantee a platform will accept every file.

## 4. Pre-download and pre-post checklist

### In CreVid

- [ ] The quality report passes all six gates.
- [ ] The opening is understandable without sound.
- [ ] Captions are readable and do not collide with important visuals.
- [ ] Important content is clear of approximate TikTok interface areas.
- [ ] The ending resolves cleanly; there is no accidental frozen last frame.
- [ ] The encoded preview has the expected duration and 9:16 dimensions.
- [ ] The file is intentionally silent or contains the reviewed AI narration.
- [ ] Any logo is a local, bounded PNG/JPEG/WebP asset you have the right to use.
- [ ] The downloaded file plays in a separate player, not only in CreVid.

### In TikTok

- [ ] Upload the downloaded file manually.
- [ ] Add the attribution caption and any hashtags you want.
- [ ] Use only music, sounds, images, logos, and other assets you have rights to use. CreVid has no music/SFX asset pipeline.
- [ ] Review TikTok's current upload rules and AI-content disclosure options; interface labels and rules can change.
- [ ] Disclose AI-generated narration or other AI content where required.
- [ ] Inspect TikTok's own preview, including caption/interface placement and sound.
- [ ] Choose **Post** yourself only after that final review.

TikTok labels and options vary by app version, account, and region; this guide deliberately does not claim a permanent button label or current platform rule.

## 5. Attribution caption

Use this accurate wording:

```text
Made with CreVid Studio — a free, open-source (MIT) motion-graphics project on GitHub.

How to make your own:
1. Describe your scene in Demo mode—0 API keys needed.
2. Review the animation and quality checks.
3. Export a vertical MP4.
4. Download it and upload it to TikTok.

GitHub: https://github.com/itzoscarz165-design/CreVid

CreVid is free; optional AI, narration, and cloud providers may charge separately.

#CreVid #OpenSource #MotionGraphics #MadeWithCreVid
```

You can copy the same caption from **Start here → Export & TikTok → Copy TikTok caption**.

### Say this

- “Made with CreVid Studio, a free, open-source MIT-licensed project hosted on GitHub.”
- “The local demo and silent export work with 0 API keys.”
- “Optional AI, narration, and cloud providers may charge separately.”
- “Download the video from CreVid, then upload it to TikTok.”

### Do not say this

- “GitHub created the video.” GitHub hosts the project; CreVid creates the scene and your browser renders the video.
- “Every part is completely free with no possible costs.” Optional third-party services can charge.
- “CreVid posted this automatically.” Publishing is manual.
- “The safe-area overlay is in the video.” Guides are preview-only.

## 6. Beginner-friendly video formula

For later content batches, a repeatable structure is:

1. **Hook (first 1–2 seconds):** show the most interesting visual or state the viewer benefit.
2. **Demonstration:** show one feature or one clear transformation.
3. **Proof:** play the actual exported result and show the quality report or final frame.
4. **Attribution:** say/show “Made with CreVid Studio—free and open source on GitHub.”
5. **Next step:** show the repository URL and the four-step caption above.

Keep one feature per video. Possible future topics include prompt-to-scene, Caption designer, Brand kits/logos, A/B/C variants, safe-area review, and aspect-batch export. Review each generated scene rather than assuming a template will always pass.

## License and third-party services

CreVid Studio is [MIT-licensed](../LICENSE). The software can be used without paying CreVid, but optional scene providers, speech providers, Supabase/cloud infrastructure, music, and other external assets or services can have separate costs and terms.
