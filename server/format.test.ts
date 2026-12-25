import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoScene } from "../shared/demo.ts";
import { cameraViewport, defaultAspectRatio, formatBeatNumber, formatRules, formatTimecode, sceneFormat } from "../shared/format.ts";
import { advancePlaybackTime, composeTransforms, elementBounds, flattenElements, sampleTransform } from "../shared/motion.ts";
import { reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import type { Element, Scene } from "../shared/scene.ts";

const copy = (scene: Scene): Scene => structuredClone(scene);
const check = (scene: Scene, id: string) => reviewScene(scene).checks.find((entry) => entry.id === id);
const keyframes = (times: number[], x = 450, y = 800) => times.map((time) => ({
  at: time,
  x,
  y,
  scale: 1,
  opacity: 1,
  rotation: 0,
  ease: "linear" as const,
}));

function paperAsPuppet(): Scene {
  const scene = copy(createDemoScene("Make a 20-second paper-cut short about starting something new"));
  return { ...scene, format: "puppet" };
}

test("each format carries its own runtime, beat, and render budget", () => {
  const spot = formatRules("spot");
  const paper = formatRules("paper");
  const puppet = formatRules("puppet");
  assert.deepEqual([spot.minDuration, spot.maxDuration], [8, 18]);
  assert.deepEqual([paper.minDuration, paper.maxDuration], [16, 30]);
  assert.deepEqual([puppet.minDuration, puppet.maxDuration], [20, 90]);
  assert.equal(spot.maxElements, 8);
  assert.equal(paper.maxElements, 8);
  assert.equal(puppet.maxElements, 40);
  assert.equal(spot.maxDepth, 0);
  assert.equal(puppet.maxDepth, 3);
  assert.equal(spot.allowsCamera, false);
  assert.equal(puppet.allowsCamera, true);
  assert.equal(spot.allowsSprites, false);
  assert.equal(puppet.allowsSprites, true);
  assert.equal(sceneFormat({}), "spot");
  assert.equal(sceneFormat({ format: "puppet" }), "puppet");
  assert.equal(defaultAspectRatio("paper"), "9:16");
  assert.equal(defaultAspectRatio("puppet"), "16:9");
});

test("player timecodes cover long-form runtimes and beat-sized labels", () => {
  assert.equal(formatTimecode(0), "00:00");
  assert.equal(formatTimecode(59.99), "00:59");
  assert.equal(formatTimecode(60), "01:00");
  assert.equal(formatTimecode(72.6), "01:12");
  assert.equal(formatTimecode(90), "01:30");
  assert.equal(formatTimecode(3661), "61:01");
  assert.equal(formatTimecode(Number.NaN), "00:00");
  assert.equal(formatBeatNumber(0), "01");
  assert.equal(formatBeatNumber(9), "10");
  assert.equal(formatBeatNumber(11), "12");
});

test("loop playback wraps cleanly while the default still ends at the scene boundary", () => {
  assert.deepEqual(advancePlaybackTime(4, 1, 6, false), { time: 5, ended: false });
  assert.deepEqual(advancePlaybackTime(5.5, 1, 6, false), { time: 6, ended: true });
  assert.deepEqual(advancePlaybackTime(5.5, 0.5, 6, true), { time: 0, ended: false });
  assert.deepEqual(advancePlaybackTime(5.75, 0.5, 6, true), { time: 0.25, ended: false });
  assert.deepEqual(advancePlaybackTime(2, 0.25, 6, true), { time: 2.25, ended: false });
  assert.deepEqual(advancePlaybackTime(0, 1, 0, true), { time: 0, ended: true });
});

test("camera viewports stay inside the stage when zoomed in", () => {
  assert.deepEqual(cameraViewport("16:9", 800, 450, 1), { left: 0, right: 1600, top: 0, bottom: 900 });
  assert.deepEqual(cameraViewport("9:16", 450, 800, 2), { left: 225, right: 675, top: 400, bottom: 1200 });
  const outside = cameraViewport("9:16", 450, 800, 0.5);
  assert.ok(outside.left < 0 && outside.top < 0);
});

test("spring motion preserves positional follow-through without invalid render channels", () => {
  const frames = [
    { at: 0, x: 0, y: 0, scale: 1, opacity: 1, rotation: 0, ease: "linear" as const },
    { at: 1, x: 100, y: 0, scale: 0.05, opacity: 0, rotation: 0, ease: "spring" as const },
  ];
  const overshoot = sampleTransform(frames, 0.28373222778246954);
  assert.ok(overshoot.x > 100, "position should retain its intentional spring overshoot");
  assert.equal(overshoot.opacity, 0);
  assert.equal(overshoot.scale, 0.05);
  assert.deepEqual(sampleTransform(frames, 1), frames[1]);
});

test("joint transforms compose position, rotation, scale, and opacity", () => {
  const parent = { x: 100, y: 100, scale: 1, rotation: 90, opacity: 0.5 };
  const child = { x: 10, y: 0, scale: 2, rotation: 10, opacity: 0.5 };
  const composed = composeTransforms(parent, child);
  assert.ok(Math.abs(composed.x - 100) < 1e-9);
  assert.ok(Math.abs(composed.y - 110) < 1e-9);
  assert.equal(composed.scale, 2);
  assert.equal(composed.rotation, 100);
  assert.equal(composed.opacity, 0.25);
});

test("group bounds follow the joint and its parts", () => {
  const part: Element = {
    id: "arm",
    type: "rect",
    width: 100,
    height: 20,
    radius: 4,
    fill: "#241D16",
    keyframes: keyframes([0, 1], 0, 0),
  };
  const group: Element = {
    id: "shoulder",
    type: "group",
    keyframes: [
      { at: 0, x: 400, y: 500, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
      { at: 1, x: 400, y: 500, scale: 1, opacity: 1, rotation: 90, ease: "linear" },
    ],
    children: [part],
  };
  const upright = elementBounds(group, sampleTransform(group.keyframes, 0), 0);
  const turned = elementBounds(group, sampleTransform(group.keyframes, 1), 1);
  assert.deepEqual([upright.left, upright.right], [350, 450]);
  assert.ok(Math.abs((turned.bottom - turned.top) - 100) < 1e-6);

  const leaves = flattenElements([group], 0.5);
  assert.equal(leaves.length, 1);
  assert.equal(leaves[0].depth, 1);
  assert.ok(leaves[0].transform.rotation > 40 && leaves[0].transform.rotation < 50);
});

test("the schema accepts nested groups, camera moves, and local sprites", () => {
  const scene = paperAsPuppet();
  const group: Element = {
    id: "puppet-body",
    type: "group",
    keyframes: scene.beats[0].elements[0].keyframes,
    children: [
      { id: "torso", type: "rect", width: 120, height: 200, radius: 12, fill: "#241D16", keyframes: scene.beats[0].elements[0].keyframes },
      { id: "head", type: "circle", radius: 40, fill: "#FFFDF7", keyframes: scene.beats[0].elements[0].keyframes },
    ],
  };
  const sprite: Element = {
    id: "hill",
    type: "sprite",
    src: "/assets/crevid-mark.png",
    width: 300,
    height: 200,
    keyframes: scene.beats[0].elements[0].keyframes,
  };
  scene.beats[0].elements = [group, sprite];
  scene.beats[0].camera = [
    { at: 0, x: 450, y: 800, scale: 1.4, opacity: 1, rotation: 0, ease: "linear" },
    { at: 1, x: 460, y: 820, scale: 1.6, opacity: 1, rotation: 0, ease: "ease-in-out" },
  ];
  assert.equal(sceneSchema.safeParse(scene).success, true);

  const remote: Scene = copy(scene);
  (remote.beats[0].elements[1] as Element & { src: string }).src = "https://example.com/x.png";
  assert.equal(sceneSchema.safeParse(remote).success, false);

  const duplicate: Scene = copy(scene);
  if (duplicate.beats[0].elements[0].type === "group") {
    duplicate.beats[0].elements[0].children[0].id = "head";
  }
  assert.equal(sceneSchema.safeParse(duplicate).success, false);
});

test("cameras and groups are refused in formats that do not allow them", () => {
  const spot = copy(createDemoScene("A product launch"));
  spot.beats[0].camera = [
    { at: 0, x: 800, y: 450, scale: 1.2, opacity: 1, rotation: 0, ease: "linear" },
    { at: 1, x: 810, y: 450, scale: 1.2, opacity: 1, rotation: 0, ease: "ease-out" },
  ];
  assert.match(check(spot, "composition")?.detail ?? "", /camera/);

  const group: Element = {
    id: "joint",
    type: "group",
    keyframes: spot.beats[0].elements[0].keyframes,
    children: [spot.beats[0].elements[0], spot.beats[0].elements[1]],
  };
  spot.beats[0].elements = [group];
  assert.match(check(spot, "performance")?.detail ?? "", /nests groups|elements/);
});

test("a puppet scene may exceed the spot budget but not its own", () => {
  const scene = paperAsPuppet();
  assert.equal(reviewScene(scene).status, "passed");

  const crowded: Scene = copy(scene);
  const template = crowded.beats[0].elements[0];
  crowded.beats[0].elements = Array.from({ length: 12 }, (_, index) => ({
    ...template,
    id: `scrap-${index}`,
    keyframes: template.keyframes,
  })) as Element[];
  assert.equal(reviewScene(crowded).status, "passed");
  assert.equal(check(crowded, "performance")?.status, "pass");

  const overflowing: Scene = copy(scene);
  overflowing.beats[0].elements = Array.from({ length: 41 }, (_, index) => ({
    ...template,
    id: `scrap-${index}`,
    keyframes: template.keyframes,
  })) as Element[];
  assert.equal(check(overflowing, "performance")?.status, "fail");
  assert.match(check(overflowing, "performance")?.detail ?? "", /40 rendered elements/);
});

test("camera moves that reveal the stage edge fail composition", () => {
  const scene = paperAsPuppet();
  scene.beats[0].camera = [
    { at: 0, x: 450, y: 800, scale: 1.5, opacity: 1, rotation: 0, ease: "linear" },
    { at: 2, x: 450, y: 800, scale: 0.6, opacity: 1, rotation: 0, ease: "ease-out" },
  ];
  assert.match(check(scene, "composition")?.detail ?? "", /zooms out|empty stage/);
});
