export const GUIDE_REPOSITORY_URL = "https://github.com/itzoscarz165-design/CreVid";
export const GUIDE_STARTER_PROMPT = "Create a 12-second animation about CreVid Studio";

export const GUIDE_DESTINATIONS = [
  "composer",
  "palette",
  "settings",
  "captions",
  "brands",
  "variants",
  "export",
  "library",
  "standards",
  "shortcuts",
  "api-keys",
  "connection",
  "narration",
  "account",
] as const;

export type GuideDestination = (typeof GUIDE_DESTINATIONS)[number];
export type GuideFeatureGroup = "create" | "direct" | "export" | "connect";

export interface GuideFeature {
  id: string;
  group: GuideFeatureGroup;
  title: string;
  location: string;
  description: string;
  needs: string;
  keywords: string;
  destination?: GuideDestination;
  action?: string;
}

export const GUIDE_FEATURE_GROUPS: { id: GuideFeatureGroup; title: string; description: string }[] = [
  { id: "create", title: "Create & organize", description: "Go from an idea to a saved, editable scene." },
  { id: "direct", title: "Direct & review", description: "Inspect the motion and make it visibly yours." },
  { id: "export", title: "Export & publish", description: "Render real files and prepare them for social upload." },
  { id: "connect", title: "Connect & customize", description: "Optional providers, storage, defaults, and workspace controls." },
];

export const GUIDE_FEATURES: GuideFeature[] = [
  {
    id: "motion-chat",
    group: "create",
    title: "Motion chat & starter prompts",
    location: "Left chat panel",
    description: "Describe the subject, mood, duration, style, and aspect ratio—or choose a welcome card. Press Enter or Send to generate a timed scene.",
    needs: "0 keys · Demo ready",
    keywords: "prompt generate create suggestion welcome chat",
    destination: "composer",
    action: "Open composer",
  },
  {
    id: "prompt-enhance",
    group: "create",
    title: "Prompt Enhance, Accept & Revert",
    location: "Composer · Enhance",
    description: "Append an editable motion brief, compare the original and additions, then Accept or Revert. Enhance never auto-generates or sends a chat request.",
    needs: "0 keys",
    keywords: "enhance direction brief diff accept revert editable",
    destination: "composer",
    action: "Write a prompt first",
  },
  {
    id: "scene-formats",
    group: "create",
    title: "Three scene formats",
    location: "Welcome cards or prompt",
    description: "Choose landscape motion spots, vertical paper-cut shorts, or jointed paper-puppet shorts in 9:16 or 16:9. Name the format and aspect in your prompt.",
    needs: "0 keys in Demo",
    keywords: "landscape paper cut puppet vertical tiktok reels shorts format",
    destination: "composer",
    action: "Try a format prompt",
  },
  {
    id: "workspaces",
    group: "create",
    title: "Separate chats & unsent drafts",
    location: "Chat tabs above the workspace",
    description: "Keep up to eight conversations separate. Each chat retains its messages, scene, input draft, and export selection; continuing a chat updates it instead of duplicating it.",
    needs: "Saved in this browser",
    keywords: "tabs projects chats draft workspaces continue eight",
    destination: "library",
    action: "Open scene library",
  },
  {
    id: "command-palette",
    group: "create",
    title: "Command palette",
    location: "Top bar or Ctrl/⌘ + K",
    description: "Search and jump to creation, settings, director tools, export, library, connections, quality, and help without hunting through the interface.",
    needs: "0 keys",
    keywords: "search command keyboard ctrl cmd k jump",
    destination: "palette",
    action: "Open command palette",
  },
  {
    id: "live-player",
    group: "direct",
    title: "Live Canvas & player controls",
    location: "Center Live Canvas",
    description: "Play/pause, seek exactly, jump between beats, restart, change speed, loop, toggle captions, and enter fullscreen. Focus the player to use its keyboard controls.",
    needs: "0 keys",
    keywords: "play pause seek beat timeline speed loop captions fullscreen player",
    destination: "shortcuts",
    action: "View player controls",
  },
  {
    id: "quality-review",
    group: "direct",
    title: "Six-gate review & issue inspection",
    location: "Quality panel below the player",
    description: "Review timeline, composition, motion, legibility, captions, and render budget. Select an issue to seek to its timestamp and highlight the element; re-run checks after edits.",
    needs: "0 keys · always enforced",
    keywords: "quality gates validation issue inspect score repair review",
    destination: "standards",
    action: "Review quality gates",
  },
  {
    id: "caption-designer",
    group: "direct",
    title: "Caption designer",
    location: "Director toolbar · Caption designer",
    description: "Choose font, size, top/bottom position, colors, background, and deterministic word highlighting. The same validated design is used in playback and export.",
    needs: "0 keys",
    keywords: "caption text font subtitle highlight word style designer",
    destination: "captions",
    action: "Open Caption designer",
  },
  {
    id: "brand-kits",
    group: "direct",
    title: "Reusable brand kits",
    location: "Director toolbar · Brand kits",
    description: "Save and reapply palette roles, typography, caption style, motion personality, and wordmarks. CreVid stores up to 12 local kits and rechecks quality before applying one.",
    needs: "0 keys · local storage",
    keywords: "brand kit palette typography style reusable wordmark",
    destination: "brands",
    action: "Open Brand kits",
  },
  {
    id: "image-logos",
    group: "direct",
    title: "Embedded image logos",
    location: "Brand kits · Logo upload",
    description: "Upload a local PNG, JPEG, or WebP up to 3 MB. CreVid bounds and embeds the raster image, places it opposite the captions inside the safe frame, and preserves it across aspects and exports.",
    needs: "0 keys · no SVG or remote assets",
    keywords: "logo watermark image png jpeg webp upload brand safe",
    destination: "brands",
    action: "Manage logo upload",
  },
  {
    id: "variants",
    group: "direct",
    title: "Deterministic A/B/C variants",
    location: "Director toolbar · A/B variants",
    description: "Compare the current scene with local Bold and Calm interpretations at a shared timestamp. Only variants that pass quality review can be kept; no provider request is made.",
    needs: "0 keys · no generative charge",
    keywords: "ab variants bold calm compare alternative deterministic",
    destination: "variants",
    action: "Compare A/B/C",
  },
  {
    id: "safe-area",
    group: "direct",
    title: "Safe-area & platform guides",
    location: "Player guide menu or Settings",
    description: "Preview title/caption-safe frames and approximate TikTok, Reels, Shorts, and YouTube interfaces. These overlays are guides only and are never encoded into the video.",
    needs: "0 keys · preview only",
    keywords: "safe area tiktok reels shorts youtube overlay guide interface",
    destination: "settings",
    action: "Open playback settings",
  },
  {
    id: "video-export",
    group: "export",
    title: "Local MP4/WebM video export",
    location: "Export video",
    description: "Choose a platform preset or custom format, 720p/1080p, 30/60 fps, bitrate, captions, and optional narration. Follow progress, cancel safely, preview the result, and download it.",
    needs: "0 keys for silent export",
    keywords: "video mp4 webm render encoder download preset resolution fps bitrate",
    destination: "export",
    action: "Open Export",
  },
  {
    id: "aspect-batches",
    group: "export",
    title: "Quality-checked aspect batches",
    location: "Export · Batch aspect ratios",
    description: "Render 16:9 and 9:16 independently. Failed conversions are skipped with a reason; passing compositions are scaled uniformly and letterboxed, never cropped. Batch downloads are manual.",
    needs: "0 keys for silent export",
    keywords: "batch aspect landscape portrait vertical letterbox crop conversion",
    destination: "export",
    action: "Open batch export",
  },
  {
    id: "tiktok-preset",
    group: "export",
    title: "TikTok preset & manual upload",
    location: "Export · Platform preset · TikTok",
    description: "CreVid's preset selects 9:16, 1080p, 30 fps, 8 Mbps, and MP4 when supported. Download the finished file, review it, then upload it yourself to TikTok. CreVid does not post or schedule.",
    needs: "0 keys for silent MP4 · browser support required",
    keywords: "tiktok social upload post vertical mp4 preset publish",
    destination: "export",
    action: "Open TikTok export",
  },
  {
    id: "json-backup",
    group: "export",
    title: "Portable JSON + quality report",
    location: "Export · JSON + report",
    description: "Download a portable scene and its quality report separately from the video. Use JSON for backup or inspection; it is not a video file.",
    needs: "0 keys",
    keywords: "json backup portable scene report download export data",
    destination: "export",
    action: "Open JSON export",
  },
  {
    id: "api-key-guide",
    group: "connect",
    title: "API key & connection overview",
    location: "Sidebar or top bar · API keys",
    description: "See the 0/1/+1 key requirements in one place and keep scene generation, narration, and cloud setup separate. Reading the guide never requires a key or sends a provider request.",
    needs: "0 keys to read",
    keywords: "api keys credentials connection overview requirements help",
    destination: "api-keys",
    action: "Open API key guide",
  },
  {
    id: "live-generation",
    group: "connect",
    title: "Optional live scene generation",
    location: "API keys · Scene generation AI",
    description: "Connect one chat/text provider using native Gemini GenerateContent or an OpenAI-shaped API with JSON output. Local and free-tier presets appear first, with plan/limit links and clearly labeled trials. Live results are schema- and quality-checked, with at most one grounded repair; failures never silently switch to Demo or a paid provider.",
    needs: "1 scene key · keyless local Ollama · free/trial terms vary",
    keywords: "live ai provider free freemium trial gemini openai openrouter groq cloudflare cerebras ollama model json key",
    destination: "connection",
    action: "Set up scene AI",
  },
  {
    id: "narration",
    group: "connect",
    title: "Optional AI narration",
    location: "API keys · AI narration voice",
    description: "Configure a separate text-to-speech provider for Export. Free-tier-eligible Gemini Interactions is listed first, paid options are labeled, and custom keyless loopback gateways are supported. Only approved beat captions are sent; audio is aligned locally. Silent export remains available, and AI voice disclosure is shown.",
    needs: "+1 separate TTS key · keyless loopback option · free/paid terms vary",
    keywords: "narration voice tts speech audio sound key provider gemini free groq elevenlabs local",
    destination: "narration",
    action: "Set up narration",
  },
  {
    id: "local-library",
    group: "connect",
    title: "Local scene library",
    location: "Sidebar · Scene library",
    description: "Reopen or delete up to eight validated scene projects stored in the current browser profile. Export video or JSON for a portable backup; clearing browser data can remove local work.",
    needs: "0 keys · browser storage",
    keywords: "library saved projects local storage reopen delete backup",
    destination: "library",
    action: "Open local library",
  },
  {
    id: "cloud-sync",
    group: "connect",
    title: "Optional account & manual cloud sync",
    location: "Sidebar profile or API keys · Account & cloud",
    description: "Configure Supabase on the server, sign in, and choose Sync now. Scene projects and deletion tombstones sync manually—never videos or AI keys. Cloud writes are not atomic.",
    needs: "Optional Supabase project + account",
    keywords: "cloud supabase account sync login library backup manual",
    destination: "account",
    action: "Open account & cloud",
  },
  {
    id: "settings",
    group: "connect",
    title: "Persistent workspace Settings",
    location: "Sidebar or top bar · Settings",
    description: "Set director, playback, accessibility, safe-area, logo-upload, and export defaults. Changes save locally; manual player/export controls stay temporary. Reset affects preferences only.",
    needs: "0 keys · local preferences",
    keywords: "settings preferences autoplay loop speed motion export defaults reset",
    destination: "settings",
    action: "Open Settings",
  },
  {
    id: "keyboard-shortcuts",
    group: "connect",
    title: "Keyboard shortcut reference",
    location: "Press ? or open Settings · Shortcuts",
    description: "See workspace and focused-player keys for sending, seeking, looping, captions, speed, fullscreen, dialogs, and the command palette.",
    needs: "0 keys",
    keywords: "keyboard shortcuts hotkeys help question mark controls",
    destination: "shortcuts",
    action: "Open shortcut reference",
  },
  {
    id: "responsive-layout",
    group: "connect",
    title: "Collapsible, responsive workspace",
    location: "Sidebar, top bar, and panel-edge controls",
    description: "Minimize the navigation, chat workspace, or Live Canvas; expand the canvas; and restore it from its rail. Layout choices are remembered and the studio adapts to mobile screens.",
    needs: "0 keys · preferences saved locally",
    keywords: "mobile responsive collapse minimize expand canvas sidebar layout rail",
  },
];

export const TIKTOK_CAPTION = `Made with CreVid Studio — a free, open-source (MIT) motion-graphics project on GitHub.

How to make your own:
1. Describe your scene in Demo mode—0 API keys needed.
2. Review the animation and quality checks.
3. Export a vertical MP4.
4. Download it and upload it to TikTok.

GitHub: ${GUIDE_REPOSITORY_URL}

CreVid is free; optional AI, narration, and cloud providers may charge separately.

#CreVid #OpenSource #MotionGraphics #MadeWithCreVid`;
