import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import {
  GUIDE_DESTINATIONS,
  GUIDE_FEATURES,
  GUIDE_FEATURE_GROUPS,
  GUIDE_REPOSITORY_URL,
  GUIDE_STARTER_PROMPT,
  TIKTOK_CAPTION,
} from "../shared/guideContent.ts";
import { enhanceMotionPrompt } from "../shared/prompt.ts";
import { reviewScene } from "../shared/quality.ts";

const REQUIRED_FEATURES = [
  "motion-chat",
  "prompt-enhance",
  "scene-formats",
  "workspaces",
  "command-palette",
  "live-player",
  "quality-review",
  "caption-designer",
  "brand-kits",
  "image-logos",
  "variants",
  "safe-area",
  "video-export",
  "aspect-batches",
  "tiktok-preset",
  "json-backup",
  "api-key-guide",
  "live-generation",
  "narration",
  "local-library",
  "cloud-sync",
  "settings",
  "keyboard-shortcuts",
  "responsive-layout",
];

test("the beginner feature inventory is complete, unique, and connected to real destinations", () => {
  const ids = GUIDE_FEATURES.map((feature) => feature.id);
  assert.equal(new Set(ids).size, ids.length, "Feature IDs must be unique");
  for (const required of REQUIRED_FEATURES) assert.ok(ids.includes(required), `Missing feature: ${required}`);
  const groups = new Set(GUIDE_FEATURE_GROUPS.map((group) => group.id));
  const destinations = new Set<string>(GUIDE_DESTINATIONS);
  for (const feature of GUIDE_FEATURES) {
    assert.ok(groups.has(feature.group), `${feature.id}: unknown group`);
    assert.ok(feature.title && feature.location && feature.description && feature.needs && feature.keywords, `${feature.id}: incomplete beginner explanation`);
    assert.equal(Boolean(feature.destination), Boolean(feature.action), `${feature.id}: destination and action must be paired`);
    if (feature.destination) assert.ok(destinations.has(feature.destination), `${feature.id}: unknown destination`);
  }
  for (const destination of GUIDE_DESTINATIONS) {
    assert.ok(GUIDE_FEATURES.some((feature) => feature.destination === destination), `No feature entry opens ${destination}`);
  }
});

test("every feature group contains actionable beginner guidance", () => {
  for (const group of GUIDE_FEATURE_GROUPS) {
    assert.ok(group.title && group.description);
    assert.ok(GUIDE_FEATURES.filter((feature) => feature.group === group.id).length >= 4, `${group.id}: too few entries`);
  }
});

test("the guide starter is a real passing demo after the server's normal prompt direction", () => {
  const scene = createDemoScene(enhanceMotionPrompt(GUIDE_STARTER_PROMPT));
  const report = reviewScene(scene);
  assert.equal(report.status, "passed", JSON.stringify(report.checks.filter((check) => check.status === "fail")));
  assert.equal(scene.duration, 12);
});

test("the TikTok attribution is accurate about the license, workflow, manual upload, and optional costs", () => {
  assert.match(TIKTOK_CAPTION, /free, open-source \(MIT\)/);
  assert.match(TIKTOK_CAPTION, /0 API keys needed/);
  assert.match(TIKTOK_CAPTION, /Export a vertical MP4/);
  assert.match(TIKTOK_CAPTION, /upload it to TikTok/);
  assert.ok(TIKTOK_CAPTION.includes(GUIDE_REPOSITORY_URL));
  assert.match(TIKTOK_CAPTION, /optional AI, narration, and cloud providers may charge separately/);
  assert.doesNotMatch(TIKTOK_CAPTION, /completely free/i);
});

test("written guides stay linked and preserve the same caption and production safety guidance", async () => {
  const [readme, beginner, tiktok, production] = await Promise.all([
    readFile(new URL("../README.md", import.meta.url), "utf8"),
    readFile(new URL("../docs/START_HERE.md", import.meta.url), "utf8"),
    readFile(new URL("../docs/tiktok.md", import.meta.url), "utf8"),
    readFile(new URL("../docs/production.md", import.meta.url), "utf8"),
  ]);
  assert.ok(readme.includes("docs/START_HERE.md") && readme.includes("docs/tiktok.md") && readme.includes("docs/production.md"));
  assert.ok(readme.includes(`all ${GUIDE_FEATURES.length} features`), "README feature count must match the inventory");
  assert.match(beginner, /Start with 0 API keys/);
  assert.match(beginner, /Preview only—never encoded/);
  assert.ok(tiktok.includes(TIKTOK_CAPTION), "Written and in-app TikTok captions must match exactly");
  assert.match(tiktok, /does not connect to TikTok, post, schedule, or store TikTok credentials/);
  assert.match(production, /npm start/);
  assert.match(production, /HOST=127\.0\.0\.1/);
  assert.match(production, /CREVID_ALLOWED_HOSTS/);
  assert.match(production, /authentication/);
  assert.match(production, /rate limiting/i);
  assert.match(production, /not encrypted at rest/);
  assert.match(readme, /npm run desktop/);
  assert.match(readme, /Stop CreVid Studio/);
  assert.match(beginner, /double-click \*\*CreVid Studio\*\*/);
  assert.match(beginner, /no terminal, download, or API key/i);
  assert.match(production, /scripts\/desktop-launcher\.mjs/);
  assert.match(production, /exact absolute `scripts\/start-production\.mjs` path/);
  assert.match(production, /not signed distributable installers/);
});
