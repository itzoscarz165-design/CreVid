import assert from "node:assert/strict";
import test from "node:test";
import { convertSceneAspect } from "../shared/aspect.ts";
import { applyBrandKit, brandKitSchema, createBrandKit } from "../shared/brand.ts";
import { brandLogoLayout } from "../shared/brandLogo.ts";
import { activeCaptionWord, captionFontSize, captionStyleFor, DEFAULT_CAPTION_STYLE } from "../shared/captions.ts";
import { createDemoScene } from "../shared/demo.ts";
import { defaultBitrateMbps, estimateExportMB, PLATFORM_PRESETS } from "../shared/exportPresets.ts";
import { reviewScene } from "../shared/quality.ts";
import { logoDataSchema, sceneSchema } from "../shared/scene.ts";
import type { CaptionStyle, Scene } from "../shared/scene.ts";
import { safeFrame, stageDimensions } from "../shared/stage.ts";
import { createCreativeVariants } from "../shared/variants.ts";
import { BRAND_KIT_LIMIT, readBrandKits, writeBrandKits } from "../src/lib/brandKits.ts";
import { fileToBrandLogo } from "../src/lib/brandLogo.ts";
import { selectMp4EncoderConfig, selectWebmEncoderConfig } from "../src/lib/videoExport.ts";

const LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const PROMPTS = [
  "Create a 12-second product launch for a creative app",
  "Explain how ideas become motion in three simple steps",
  "Make a cinematic story about curiosity",
  "Animate a bold title ident for CreVid",
  "Make a 20-second paper-cut short about starting something new",
  "Create a 36-second landscape paper puppet about a fox crossing a wall",
  "Create a 36-second vertical paper puppet TikTok about a fox crossing a wall",
];

function withCaptionStyle(scene: Scene, captionStyle: CaptionStyle): Scene {
  return sceneSchema.parse({ ...structuredClone(scene), captionStyle });
}

test("caption styling is validated and word timing is deterministic", () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  assert.deepEqual(captionStyleFor(scene), DEFAULT_CAPTION_STYLE);
  const style: CaptionStyle = { fontFamily: "serif", fontScale: 1.1, position: "top", background: true, color: "light", highlight: true };
  const styled = withCaptionStyle(scene, style);
  assert.deepEqual(styled.captionStyle, style);
  assert.equal(reviewScene(styled).status, "passed");
  assert.equal(activeCaptionWord("one two three four", 0, 4, true), 0);
  assert.equal(activeCaptionWord("one two three four", 2, 4, true), 2);
  assert.equal(activeCaptionWord("one two three four", 4, 4, true), 3);
  assert.equal(activeCaptionWord("one two three four", 2, 4, false), -1);

  const small = withCaptionStyle(scene, { ...style, fontScale: 0.9, highlight: false });
  assert.equal(captionFontSize(small), 20);
  const captions = reviewScene(small).checks.find((check) => check.id === "captions");
  assert.equal(captions?.status, "fail");
  assert.match(captions?.detail ?? "", /at least 22px/);
  assert.ok(captions?.issues?.[0]?.suggestion.includes("larger caption"));
});

test("caption readability failures can be corrected without changing the scene artwork", () => {
  const paper = createDemoScene("Make a 20-second paper-cut short about starting something new");
  const unreadable = withCaptionStyle(paper, { ...DEFAULT_CAPTION_STYLE, background: false, color: "light" });
  assert.equal(reviewScene(unreadable).checks.find((check) => check.id === "captions")?.status, "fail");
  const corrected = withCaptionStyle(paper, { ...DEFAULT_CAPTION_STYLE, background: false, color: "dark" });
  assert.equal(reviewScene(corrected).checks.find((check) => check.id === "captions")?.status, "pass");
  assert.deepEqual(corrected.beats, paper.beats);
});

test("quality issues expose an exact beat, element, timestamp, and fix", () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const tile = scene.beats[0].elements.find((element) => element.id === "opening-tile");
  assert.ok(tile);
  tile.keyframes = tile.keyframes.map((frame, index) => index === tile.keyframes.length - 1 ? { ...frame, x: -100 } : frame);
  const composition = reviewScene(scene).checks.find((check) => check.id === "composition");
  assert.equal(composition?.status, "fail");
  const issue = composition?.issues?.find((item) => item.elementId === "opening-tile" && item.message.includes("safe frame"));
  assert.ok(issue);
  assert.equal(issue.beatId, "opening");
  assert.ok(issue.time > 0 && issue.time <= scene.beats[0].duration);
  assert.match(issue.suggestion, /title-safe frame|camera/);
  assert.match(issue.message, new RegExp(`at ${issue.time.toFixed(2)}s`));
});

test("brand kits apply palette, typography, captions, motion, and vector wordmarks without mutation", () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const original = structuredClone(scene);
  const kit = {
    ...createBrandKit(scene, "Acme Studio", "acme", "2026-01-01T00:00:00.000Z"),
    fontFamily: "serif" as const,
    motion: "bold" as const,
    wordmark: "ACME",
    showWordmark: true,
    captionStyle: { ...DEFAULT_CAPTION_STYLE, position: "top" as const, highlight: true },
  };
  const branded = applyBrandKit(scene, kit);
  assert.deepEqual(scene, original);
  assert.equal(branded.captionStyle?.position, "top");
  assert.equal(branded.beats[branded.beats.length - 1].elements.find((element) => element.id === "resolution-kicker")?.type, "text");
  const wordmark = branded.beats[branded.beats.length - 1].elements.find((element) => element.id === "resolution-kicker");
  assert.ok(wordmark?.type === "text");
  assert.equal(wordmark.text, "ACME");
  assert.equal(wordmark.fontFamily, "serif");
  assert.equal(reviewScene(branded).status, "passed");
});

test("brand kit persistence revalidates stored data and enforces the local limit", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, String(value)); },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  try {
    const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
    const kits = Array.from({ length: BRAND_KIT_LIMIT + 2 }, (_, index) => createBrandKit(scene, `Kit ${index}`, `kit-${index}`, "2026-01-01T00:00:00.000Z"));
    assert.equal(writeBrandKits(kits), true);
    assert.equal(readBrandKits().length, BRAND_KIT_LIMIT);
    assert.equal(readBrandKits()[0].name, "Kit 0");
    values.set("crevid:brand-kits:v1", "not json");
    assert.deepEqual(readBrandKits(), []);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("all built-in formats have passing deterministic A/B/C variants", () => {
  for (const prompt of PROMPTS) {
    const scene = createDemoScene(prompt);
    const variants = createCreativeVariants(scene);
    assert.equal(variants.length, 3, prompt);
    assert.deepEqual(variants[0].scene, scene, prompt);
    for (const variant of variants) {
      assert.equal(variant.quality.status, "passed", `${prompt} · ${variant.id} · ${variant.quality.checks.filter((check) => check.status === "fail").map((check) => check.detail).join(" · ")}`);
    }
    assert.notDeepEqual(variants[1].scene, scene, prompt);
    assert.notDeepEqual(variants[2].scene, scene, prompt);
  }
});

test("aspect conversion letterboxes complete spot and paper scenes without mutating the source", () => {
  for (const prompt of PROMPTS.slice(0, 5)) {
    const scene = createDemoScene(prompt);
    const original = structuredClone(scene);
    const target = scene.aspectRatio === "16:9" ? "9:16" : "16:9";
    const converted = convertSceneAspect(scene, target);
    assert.equal(converted.aspectRatio, target, prompt);
    assert.deepEqual(scene, original, prompt);
    assert.equal(reviewScene(converted).status, "passed", `${prompt} · ${reviewScene(converted).checks.filter((check) => check.status === "fail").map((check) => check.detail).join(" · ")}`);
    assert.deepEqual(convertSceneAspect(scene, scene.aspectRatio), scene);
  }
});

test("embedded logos are safe, caption-aware, persistent, and preserved by variants and aspect conversion", () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const kit = {
    ...createBrandKit(scene, "Logo kit", "logo-kit", "2026-01-01T00:00:00.000Z"),
    logoSrc: LOGO,
    logoAspectRatio: 1.5,
    showLogo: true,
  };
  const branded = applyBrandKit(scene, kit);
  assert.equal(branded.brandLogo?.src, LOGO);
  assert.equal(branded.brandLogo?.aspectRatio, 1.5);
  assert.equal(reviewScene(branded).status, "passed");
  assert.equal(scene.brandLogo, undefined, "Applying a kit must not mutate the source");

  for (const position of ["bottom", "top"] as const) {
    const positioned = withCaptionStyle(branded, { ...DEFAULT_CAPTION_STYLE, position });
    const layout = brandLogoLayout(positioned);
    assert.ok(layout);
    const stage = stageDimensions(positioned.aspectRatio);
    const safe = safeFrame(positioned.aspectRatio);
    assert.ok(layout.x - layout.width / 2 >= safe.left && layout.x + layout.width / 2 <= safe.right);
    assert.ok(layout.y - layout.height / 2 >= safe.top && layout.y + layout.height / 2 <= safe.bottom);
    assert.ok(position === "top" ? layout.y > stage.height / 2 : layout.y < stage.height / 2);
  }

  const converted = convertSceneAspect(branded, "9:16");
  assert.deepEqual(converted.brandLogo, branded.brandLogo);
  assert.equal(reviewScene(converted).status, "passed");
  for (const variant of createCreativeVariants(branded)) {
    assert.equal(variant.scene.brandLogo?.src, LOGO);
    assert.equal(variant.quality.status, "passed");
  }
  assert.equal(applyBrandKit(branded, { ...kit, showLogo: false }).brandLogo, undefined);

  const legacy = structuredClone(createBrandKit(scene, "Legacy kit", "legacy", "2026-01-01T00:00:00.000Z")) as unknown as Record<string, unknown>;
  delete legacy.logoSrc;
  delete legacy.logoAspectRatio;
  delete legacy.showLogo;
  const parsedLegacy = brandKitSchema.parse(legacy);
  assert.equal(parsedLegacy.logoSrc, "");
  assert.equal(parsedLegacy.logoAspectRatio, 1);
  assert.equal(parsedLegacy.showLogo, false);
  assert.equal(logoDataSchema.safeParse("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=").success, false);
  assert.equal(logoDataSchema.safeParse("https://example.com/logo.png").success, false);
  assert.equal(logoDataSchema.safeParse(`data:image/png;base64,${"A".repeat(140_000)}`).success, false);
  assert.equal(brandKitSchema.safeParse({ ...kit, logoSrc: "" }).success, false);
});

test("logo upload rejects unsupported formats before reading the file", async () => {
  const svg = new File(["<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"], "logo.svg", { type: "image/svg+xml" });
  await assert.rejects(fileToBrandLogo(svg), /PNG, JPEG, or WebP/);
  const oversized = new File([new Uint8Array(3 * 1024 * 1024 + 1)], "logo.png", { type: "image/png" });
  await assert.rejects(fileToBrandLogo(oversized), /smaller than 3 MB/);
});

test("platform presets and size estimates are deterministic", () => {
  assert.equal(defaultBitrateMbps("mp4", 1080, 60), 14);
  assert.equal(defaultBitrateMbps("mp4", 720, 30), 6);
  assert.equal(defaultBitrateMbps("webm", 1080, 30), 10);
  assert.ok(Math.abs(estimateExportMB(12, 6) - 9.27) < 1e-9);
  assert.ok(estimateExportMB(12, 6, true) > estimateExportMB(12, 6));
  assert.ok(PLATFORM_PRESETS.length >= 4);
  for (const preset of PLATFORM_PRESETS) {
    assert.ok(preset.bitrateMbps >= 0.5 && preset.bitrateMbps <= 30);
    assert.ok(estimateExportMB(20, preset.bitrateMbps) > 0);
  }
});

test("custom bitrate reaches MP4 and WebM encoder configurations", async () => {
  let mp4Config: VideoEncoderConfig | undefined;
  const mp4 = await selectMp4EncoderConfig(720, 30, async (config) => {
    mp4Config = config;
    return true;
  }, "16:9", 3_200_000);
  assert.equal(mp4?.bitrate, 3_200_000);
  assert.equal(mp4Config?.bitrate, 3_200_000);

  let webmConfig: VideoEncoderConfig | undefined;
  const webm = await selectWebmEncoderConfig(720, 30, async (config) => {
    webmConfig = config;
    return true;
  }, "9:16", 4_500_000);
  assert.equal(webm?.bitrate, 4_500_000);
  assert.equal(webmConfig?.bitrate, 4_500_000);
  assert.equal(webmConfig?.width, 720);
  assert.equal(webmConfig?.height, 1280);
});
