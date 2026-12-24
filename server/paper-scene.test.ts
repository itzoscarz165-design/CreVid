import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoReply, createDemoScene } from "../shared/demo.ts";
import { reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import type { Scene } from "../shared/scene.ts";

const copy = (scene: Scene): Scene => structuredClone(scene);

const PAPER_PROMPTS = [
  "Make a 20-second paper-cut short about starting something new",
  "Create a paper animation about a tiny bakery",
  "Make a TikTok paper short for a coffee brand",
  "Animate a vertical stop-motion collage about winter",
  "Create a papercut video about modular synths",
  "Make a portrait reel about a bookshop cat",
];

const paperPalette = { background: "#F4EAD8", foreground: "#241D16", accent: "#A83E26", muted: "#6E5D48" };

test("paper prompts produce a vertical paper-cut scene that passes every gate", () => {
  for (const prompt of PAPER_PROMPTS) {
    const scene = createDemoScene(prompt);
    const report = reviewScene(scene);
    assert.equal(scene.aspectRatio, "9:16", prompt);
    assert.equal(scene.beats.length, 4, prompt);
    assert.deepEqual(scene.palette, paperPalette, prompt);
    assert.equal(report.status, "passed", `${prompt}: ${JSON.stringify(report.checks)}`);
    assert.equal(report.score, 100, prompt);
  }
});

test("paper runtime honors the request and clamps to the 16–30 second range", () => {
  const cases: Array<[string, number]> = [
    ["Make a 20-second paper-cut short about starting something new", 20],
    ["Make a 10-second paper-cut short about starting something new", 16],
    ["Make a 45-second paper-cut short about starting something new", 30],
    ["Make a paper-cut short about starting something new", 24],
  ];
  for (const [prompt, expected] of cases) {
    const scene = createDemoScene(prompt);
    assert.equal(scene.duration, expected, prompt);
    const total = scene.beats.reduce((sum, beat) => sum + beat.duration, 0);
    assert.ok(Math.abs(total - scene.duration) < 0.01, prompt);
    for (const beat of scene.beats) {
      assert.ok(beat.duration >= 2.4 && beat.duration <= 8, `${prompt}: beat ${beat.id} is ${beat.duration}s`);
    }
  }
});

test("a long subject is split into large, readable paper lines", () => {
  const scene = createDemoScene("Create a 24-second paper-cut short about an extraordinarily long product launch title for a creative app");
  const cover = scene.beats[0];
  const lines = cover.elements.filter((element) => element.id.startsWith("cover-title"));
  assert.ok(lines.length >= 1 && lines.length <= 2);
  for (const line of lines) {
    assert.equal(line.type, "text");
    if (line.type !== "text") continue;
    assert.ok(line.text.length <= 24, `${line.id} is ${line.text.length} characters`);
    assert.ok(line.fontSize >= 28, `${line.id} is ${line.fontSize}px`);
  }
  assert.equal(reviewScene(scene).status, "passed");
});

test("paper scenes stay inside the element and keyframe budget", () => {
  for (const prompt of PAPER_PROMPTS) {
    const scene = createDemoScene(prompt);
    for (const beat of scene.beats) {
      assert.ok(beat.elements.length <= 8, `${prompt} ${beat.id} has ${beat.elements.length} elements`);
      const frames = beat.elements.reduce((sum, element) => sum + element.keyframes.length, 0);
      assert.ok(frames <= 56, `${prompt} ${beat.id} has ${frames} keyframes`);
      assert.equal(beat.elements.filter((element) => element.type === "path").length, 0);
    }
    assert.equal(sceneSchema.safeParse(scene).success, true);
  }
});

test("paper composition is reviewed against the portrait safe frame", () => {
  const scene = copy(createDemoScene("Make a 20-second paper-cut short about starting something new"));
  const card = scene.beats[1].elements.find((element) => element.id === "steps-card-1");
  assert.ok(card);
  if (!card) return;
  card.keyframes = card.keyframes.map((frame) => ({ ...frame, x: 880 }));
  const report = reviewScene(scene);
  assert.equal(report.checks.find((check) => check.id === "composition")?.status, "fail");
});

test("non-paper prompts still get the landscape spot", () => {
  const scene = createDemoScene("Create a 12-second product launch for a creative app");
  assert.equal(scene.aspectRatio, "16:9");
  assert.equal(scene.beats.length, 3);
  assert.equal(reviewScene(scene).status, "passed");
});

test("the demo reply describes the paper short honestly", () => {
  const scene = createDemoScene("Make a 20-second paper-cut short about starting something new");
  const reply = createDemoReply(scene);
  assert.match(reply, /paper-cut demo/);
  assert.match(reply, /20\.0s vertical short/);
  assert.ok(reply.length <= 400);
});
