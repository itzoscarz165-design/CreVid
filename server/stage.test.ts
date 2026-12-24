import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import { reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import { exportDimensions, safeFrame, stageDimensions } from "../shared/stage.ts";
import type { Scene } from "../shared/scene.ts";

const copy = (scene: Scene): Scene => structuredClone(scene);
const ids = (scene: Scene) => reviewScene(scene).checks.map((check) => check.id);

test("stage geometry covers landscape and vertical short-form frames", () => {
  assert.deepEqual(stageDimensions("16:9"), { width: 1600, height: 900 });
  assert.deepEqual(stageDimensions("9:16"), { width: 900, height: 1600 });
  assert.deepEqual(safeFrame("16:9"), { left: 56, right: 1544, top: 48, bottom: 852 });
  assert.deepEqual(safeFrame("9:16"), { left: 56, right: 844, top: 48, bottom: 1552 });
});

test("export dimensions stay 720p/1080p on the short side", () => {
  assert.deepEqual(exportDimensions(720), { width: 1280, height: 720 });
  assert.deepEqual(exportDimensions(1080), { width: 1920, height: 1080 });
  assert.deepEqual(exportDimensions(720, "9:16"), { width: 720, height: 1280 });
  assert.deepEqual(exportDimensions(1080, "9:16"), { width: 1080, height: 1920 });
});

test("the schema accepts 9:16 and rejects unknown aspect ratios", () => {
  const portrait = { ...copy(createDemoScene("A product launch")), aspectRatio: "9:16" };
  assert.equal(sceneSchema.safeParse(portrait).success, true);
  assert.equal(sceneSchema.safeParse({ ...portrait, aspectRatio: "1:1" }).success, false);
});

test("landscape geometry is still reviewed against the landscape safe frame", () => {
  const landscape = copy(createDemoScene("A product launch"));
  assert.equal(reviewScene(landscape).status, "passed");

  // The same coordinates are outside the narrower portrait safe frame, so the gate must fail.
  const portrait = { ...copy(landscape), aspectRatio: "9:16" as const };
  const checks = reviewScene(portrait).checks;
  assert.deepEqual(ids(portrait), ["timeline", "composition", "motion", "legibility", "captions", "performance"]);
  assert.equal(checks.find((check) => check.id === "composition")?.status, "fail");
  assert.match(checks.find((check) => check.id === "composition")?.detail ?? "", /safe frame/);
});

test("the timeline gate applies the runtime limit for the scene's format", () => {
  const landscape = copy(createDemoScene("A product launch"));
  assert.equal(landscape.duration, 11.4);
  const long = { ...copy(landscape), duration: 20, beats: landscape.beats.map((beat) => ({ ...beat, duration: beat.duration * (20 / landscape.duration) })) };
  assert.equal(reviewScene(long).checks.find((check) => check.id === "timeline")?.status, "fail");
  assert.match(reviewScene(long).checks.find((check) => check.id === "timeline")?.detail ?? "", /8–18/);

  // The runtime comes from the format, so the stage alone does not buy extra length.
  const vertical = { ...copy(long), aspectRatio: "9:16" as const };
  assert.match(reviewScene(vertical).checks.find((check) => check.id === "timeline")?.detail ?? "", /8–18/);

  // A paper-cut scene of the same length is inside its own contract.
  const paper = { ...copy(vertical), format: "paper" as const };
  assert.doesNotMatch(reviewScene(paper).checks.find((check) => check.id === "timeline")?.detail ?? "", /Runtime must/);
});
