import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import {
  assertVideoExportScene,
  createVideoFileName,
  formatFileSize,
  getVideoExportSupport,
  patchWebmDuration,
  resolutionDimensions,
  sampleScene,
  selectMp4EncoderConfig,
  selectWebmEncoderConfig,
  supportsVideoSettings,
  videoFrameCount,
  videoFrameTiming,
} from "../src/lib/videoExport.ts";

test("WebCodecs MP4 selection uses level-appropriate candidates and fails closed", async () => {
  const attempted: VideoEncoderConfig[] = [];
  const config = await selectMp4EncoderConfig(1080, 60, async (candidate) => {
    attempted.push(candidate);
    return candidate.codec === "avc1.4d002a";
  });
  assert.equal(config?.codec, "avc1.4d002a");
  assert.equal(config?.width, 1920);
  assert.equal(config?.height, 1080);
  assert.equal(config?.framerate, 60);
  assert.deepEqual(attempted.map((candidate) => candidate.codec), ["avc1.64002a", "avc1.4d002a"]);
  assert.equal(await selectMp4EncoderConfig(720, 30, async () => false), null);
  assert.equal(await selectMp4EncoderConfig(720, 30), null);
});

test("frame timestamps use cumulative rounding and end at the exact duration", () => {
  assert.deepEqual(videoFrameTiming(0, 30, 12), { timestamp: 0, duration: 33333 });
  assert.deepEqual(videoFrameTiming(1, 30, 12), { timestamp: 33333, duration: 33334 });
  const last = videoFrameTiming(359, 30, 12);
  assert.equal(last.timestamp + last.duration, 12_000_000);
  const last60 = videoFrameTiming(719, 60, 12);
  assert.equal(last60.timestamp + last60.duration, 12_000_000);
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const unaligned = { ...scene, duration: 12.01 };
  assert.equal(videoFrameCount(unaligned, 30), 361);
  const shortLast = videoFrameTiming(360, 30, unaligned.duration);
  assert.deepEqual(shortLast, { timestamp: 12_000_000, duration: 10_000 });
  assert.equal(shortLast.timestamp + shortLast.duration, 12_010_000);
});

test("WebCodecs WebM selection supports VP8 with a VP9 fallback", async () => {
  const config = await selectWebmEncoderConfig(720, 30, async (candidate) => candidate.codec === "vp09.00.10.08");
  assert.equal(config?.codec, "vp09.00.10.08");
  assert.equal(config?.width, 1280);
  assert.equal(config?.height, 720);
  assert.equal(await selectWebmEncoderConfig(720, 30, async () => false), null);
  assert.equal(await selectWebmEncoderConfig(720, 30), null);
});

test("video settings offer both containers at HD/Full HD and 30/60 fps", () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  for (const format of ["mp4", "webm"] as const) {
    for (const resolution of [720, 1080] as const) {
      for (const fps of [30, 60] as const) assert.equal(supportsVideoSettings(format, resolution, fps), true);
    }
  }
  assert.equal(supportsVideoSettings("webm", 1440 as 1080, 30), false);
  assert.equal(supportsVideoSettings("webm", 720, 24 as 30), false);
  assert.equal(videoFrameCount(scene, 30), 360);
  assert.equal(videoFrameCount(scene, 60), 720);
});

test("video export support detection is safe outside a browser", () => {
  const support = getVideoExportSupport();
  assert.equal(support.webCodecs, false);
  assert.deepEqual(support.formats, { mp4: null, webm: null });
});

test("WebM duration finalization patches only the header and includes the last frame", () => {
  const buffer = new ArrayBuffer(64);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  bytes.set([0x44, 0x89, 0x88], 4);
  view.setFloat64(7, 11966, false);
  bytes.set([0x1f, 0x43, 0xb6, 0x75], 40);
  bytes.set([0x44, 0x89, 0x88], 50); // A decoy in frame data must not be touched.
  view.setFloat64(53, 42, false);
  patchWebmDuration(buffer, 12);
  assert.equal(view.getFloat64(7, false), 12000);
  assert.equal(view.getFloat64(53, false), 42);
  assert.throws(() => patchWebmDuration(new ArrayBuffer(32), 12), /duration header/);
});

test("video dimensions, file names, and size labels are deterministic", () => {
  assert.deepEqual(resolutionDimensions(720), { width: 1280, height: 720 });
  assert.deepEqual(resolutionDimensions(1080), { width: 1920, height: 1080 });
  assert.equal(createVideoFileName("Hello, CreVid!", "webm"), "hello-crevid.webm");
  assert.equal(createVideoFileName("***", "mp4"), "crevid-scene.mp4");
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(2048), "2.0 KB");
  assert.equal(formatFileSize(1024 * 1024), "1.0 MB");
});

test("video export independently enforces the scene schema and quality gates", () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  assert.equal(assertVideoExportScene(scene).duration, scene.duration);
  const invisible = {
    ...scene,
    beats: scene.beats.map((beat) => ({
      ...beat,
      elements: beat.elements.map((element) => ({
        ...element,
        keyframes: element.keyframes.map((frame) => ({ ...frame, opacity: 0 })),
      })),
    })),
  };
  assert.throws(() => assertVideoExportScene(invisible), /quality gates/);
  assert.throws(() => assertVideoExportScene({ ...scene, title: "x" }), /valid scene format/);
});

test("video sampling matches player beat boundaries and clamps the timeline", () => {
  const scene = createDemoScene("Create a 12-second animation about CreVid Studio");
  const firstEnd = scene.beats[0].duration;
  assert.equal(sampleScene(scene, -1).beatIndex, 0);
  assert.equal(sampleScene(scene, 0).localTime, 0);
  assert.equal(sampleScene(scene, firstEnd).beatIndex, 1);
  assert.equal(sampleScene(scene, firstEnd).localTime, 0);
  const final = sampleScene(scene, scene.duration + 10);
  assert.equal(final.beatIndex, scene.beats.length - 1);
  assert.equal(final.localTime, scene.beats[scene.beats.length - 1].duration);
});
