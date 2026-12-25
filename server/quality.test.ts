import assert from "node:assert/strict";
import test from "node:test";
import { createDemoScene, titleFromPrompt } from "../shared/demo.ts";
import { reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import type { Element, Scene } from "../shared/scene.ts";

const copy = (scene: Scene): Scene => structuredClone(scene);

function checkStatus(scene: Scene, id: string) {
  return reviewScene(scene).checks.find((check) => check.id === id)?.status;
}

test("demo scenes pass every quality gate across subjects and runtimes", () => {
  const prompts = [
    "Create a 12-second product launch for a creative app",
    "Explain how ideas become motion in three simple steps",
    "Make a cinematic story about curiosity",
    "Animate a bold title ident for CreVid",
    "Make a 9-second scene about space",
    "Create a 15-second film about ocean life",
    `Create an animation about ${"W".repeat(46)}`,
    "Create an animation about an extraordinarily long product launch title for a creative app",
  ];

  for (const prompt of prompts) {
    const scene = createDemoScene(prompt);
    const report = reviewScene(scene);
    assert.equal(report.status, "passed", `${prompt}: ${JSON.stringify(report.checks)}`);
    assert.equal(report.score, 100);
    assert.equal(report.checks.length, 6);
    assert.equal(scene.captions, true);
  }
});

test("requested runtime is honored and title cleanup keeps the subject", () => {
  const scene = createDemoScene("Create a 12-second product launch for a creative app");
  assert.equal(scene.duration, 12);
  assert.equal(titleFromPrompt("Create a 12-second product launch for a creative app"), "A product launch for a creative app");
  assert.ok(Math.abs(scene.beats.reduce((sum, beat) => sum + beat.duration, 0) - scene.duration) < 0.01);
});

test("schema rejects inconsistent timeline math and duplicate ids", () => {
  const wrongDuration = copy(createDemoScene("A product launch"));
  wrongDuration.duration += 1;
  assert.throws(() => sceneSchema.parse(wrongDuration), /duration/);

  const duplicate = copy(createDemoScene("A product launch"));
  duplicate.beats[1].elements[0].id = duplicate.beats[0].elements[0].id;
  assert.throws(() => sceneSchema.parse(duplicate), /Duplicate id/);
});

test("quality control rejects a blank opening", () => {
  const scene = copy(createDemoScene("A product launch"));
  for (const beat of scene.beats) {
    for (const element of beat.elements) {
      element.keyframes = [
        ...element.keyframes.map((frame) => (frame.at < 0.8 ? { ...frame, opacity: 0 } : frame)),
        { ...element.keyframes[0], at: 0.8, opacity: 0 },
      ].sort((a, b) => a.at - b.at);
    }
  }
  assert.equal(checkStatus(scene, "motion"), "fail");
});

test("quality control rejects visible dead holds even when static keyframes are frequent", () => {
  const scene = copy(createDemoScene("A product launch"));
  for (const beat of scene.beats) {
    for (const element of beat.elements) {
      const first = element.keyframes[0];
      const settled = element.keyframes[element.keyframes.length - 1];
      const times = [0, 0.5];
      for (let time = 1.5; time < beat.duration; time += 1) times.push(time);
      times.push(beat.duration);
      element.keyframes = times.map((at, index) => ({
        ...(index === 0 ? first : settled),
        at,
        ease: index === 1 ? "ease-out" : "linear",
      }));
    }
  }
  const motion = reviewScene(scene).checks.find((check) => check.id === "motion");
  assert.equal(motion?.status, "fail");
  assert.match(motion?.detail ?? "", /visible dead hold/);
});

test("quality control ignores camera channels that the renderer does not consume", () => {
  const scene = copy(createDemoScene("Create a 36-second landscape paper puppet about a fox crossing a wall"));
  for (const beat of scene.beats) {
    assert.ok(beat.camera?.length, "puppet fixture must have a camera");
    const freeze = (element: Element): void => {
      const settled = element.keyframes[element.keyframes.length - 1];
      element.keyframes = [
        { ...settled, at: 0, ease: "linear" },
        { ...settled, at: beat.duration, ease: "linear" },
      ];
      if (element.type === "group") element.children.forEach(freeze);
    };
    beat.elements.forEach(freeze);
    const camera = beat.camera[beat.camera.length - 1];
    beat.camera = [
      { ...camera, at: 0, opacity: 0, rotation: 0, ease: "linear" },
      { ...camera, at: beat.duration, opacity: 1, rotation: 45, ease: "ease-in-out" },
    ];
  }
  assert.doesNotThrow(() => sceneSchema.parse(scene));
  const motion = reviewScene(scene).checks.find((check) => check.id === "motion");
  assert.equal(motion?.status, "fail");
  assert.match(motion?.detail ?? "", /completely static/);
  assert.match(motion?.detail ?? "", /visible dead hold/);
});

test("quality control rejects low-contrast typography", () => {
  const scene = copy(createDemoScene("A product launch"));
  const title = scene.beats[0].elements.find((element) => element.id === "opening-title");
  assert.ok(title?.type === "text");
  if (title?.type === "text") title.fill = scene.palette.background;
  assert.equal(checkStatus(scene, "legibility"), "fail");
});

test("quality control rejects visible elements outside the safe frame", () => {
  const scene = copy(createDemoScene("A product launch"));
  const title = scene.beats[0].elements.find((element) => element.id === "opening-title");
  assert.ok(title);
  if (title) {
    title.keyframes = title.keyframes.map((frame) => ({ ...frame, x: 1700, opacity: 1 }));
  }
  assert.equal(checkStatus(scene, "composition"), "fail");
});

test("quality control validates actual path geometry and bounds", () => {
  const malformed = copy(createDemoScene("A product launch"));
  const malformedPath = malformed.beats[2].elements.find((element) => element.type === "path");
  assert.ok(malformedPath?.type === "path");
  if (malformedPath?.type === "path") malformedPath.d = "M 0 0 L 100";
  assert.doesNotThrow(() => sceneSchema.parse(malformed));
  assert.equal(checkStatus(malformed, "composition"), "fail");

  const outside = copy(createDemoScene("A product launch"));
  const outsidePath = outside.beats[2].elements.find((element) => element.type === "path");
  assert.ok(outsidePath?.type === "path");
  if (outsidePath?.type === "path") outsidePath.d = "M 0 0 L 1000 0";
  assert.equal(checkStatus(outside, "composition"), "fail");
});

test("quality control includes rotation in safe-frame bounds", () => {
  const scene = copy(createDemoScene("A product launch"));
  const tile = scene.beats[0].elements.find((element) => element.id === "opening-tile");
  assert.ok(tile);
  if (tile) {
    tile.keyframes = tile.keyframes.map((frame) => ({ ...frame, x: 56, y: 48, rotation: 45, opacity: 1 }));
  }
  assert.equal(checkStatus(scene, "composition"), "fail");
});

test("quality control catches spring overshoot between otherwise safe keyframes", () => {
  const scene = copy(createDemoScene("A product launch"));
  const beat = scene.beats[0];
  const template = beat.elements.find((element) => element.type === "rect");
  assert.ok(template?.type === "rect");
  const moving = structuredClone(template);
  moving.id = "spring-overshoot";
  moving.width = 100;
  moving.height = 100;
  moving.keyframes = [
    { at: 0, x: 1400, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
    { at: 0.1, x: 1400, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
    { at: 0.2, x: 1490, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "spring" },
    { at: beat.duration, x: 1490, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
  ];
  const witness = structuredClone(template);
  witness.id = "static-witness";
  witness.width = 100;
  witness.height = 100;
  witness.keyframes = [
    { at: 0, x: 800, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
    { at: beat.duration, x: 800, y: 405, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
  ];
  beat.elements = [moving, witness];
  assert.doesNotThrow(() => sceneSchema.parse(scene));
  const composition = reviewScene(scene).checks.find((check) => check.id === "composition");
  assert.equal(composition?.status, "fail");
  assert.match(composition?.detail ?? "", /spring-overshoot leaves the safe frame/);
});

test("quality control rejects props crossing text", () => {
  const scene = copy(createDemoScene("A product launch"));
  const tile = scene.beats[0].elements.find((element) => element.id === "opening-tile");
  assert.ok(tile);
  if (tile) {
    tile.keyframes = tile.keyframes.map((frame) => ({ ...frame, x: 800, y: 405, opacity: 1, scale: 1, rotation: 0 }));
  }
  assert.equal(checkStatus(scene, "composition"), "fail");
});

test("quality control measures contrast against the surface beneath text", () => {
  const scene = copy(createDemoScene("A product launch"));
  const card = scene.beats[1].elements.find((element) => element.id === "development-card-1");
  assert.ok(card?.type === "rect");
  if (card?.type === "rect") card.fill = scene.palette.accent;
  assert.equal(checkStatus(scene, "legibility"), "fail");
});

test("quality control catches text collisions between midpoint samples", () => {
  const scene = copy(createDemoScene("A product launch"));
  const beat = scene.beats[0];
  const duration = beat.duration;
  const title = beat.elements.find((element) => element.id === "opening-title");
  const kicker = beat.elements.find((element) => element.id === "opening-kicker");
  assert.ok(title?.type === "text" && kicker?.type === "text");
  const frames = (quarterY: number, finalY: number) => [
    { at: 0, x: 800, y: finalY, scale: 1, opacity: 0, rotation: 0, ease: "linear" as const },
    { at: duration * 0.25, x: 800, y: quarterY, scale: 1, opacity: 1, rotation: 0, ease: "linear" as const },
    { at: duration * 0.5, x: 800, y: finalY, scale: 1, opacity: 1, rotation: 0, ease: "linear" as const },
    { at: duration, x: 800, y: finalY, scale: 1, opacity: 1, rotation: 0, ease: "linear" as const },
  ];
  title.keyframes = frames(405, 405);
  kicker.keyframes = frames(405, 240);
  const composition = reviewScene(scene).checks.find((check) => check.id === "composition");
  assert.equal(composition?.status, "fail");
  assert.match(composition?.detail ?? "", /opening-kicker overlaps opening-title/);
});

test("quality control catches contrast changes during a transition", () => {
  const scene = copy(createDemoScene("A product launch"));
  const beat = scene.beats[1];
  const duration = beat.duration;
  const panel: Element = {
    id: "contrast-panel",
    type: "rect",
    width: 300,
    height: 210,
    radius: 24,
    fill: scene.palette.accent,
    keyframes: [
      { at: 0, x: 800, y: 450, scale: 1, opacity: 0, rotation: 0, ease: "linear" },
      { at: duration * 0.25, x: 800, y: 450, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
      { at: duration * 0.5, x: 800, y: 450, scale: 1, opacity: 0, rotation: 0, ease: "linear" },
      { at: duration, x: 800, y: 450, scale: 1, opacity: 0, rotation: 0, ease: "linear" },
    ],
  };
  const labelIndex = beat.elements.findIndex((element) => element.id === "development-label-2");
  assert.ok(labelIndex > 0);
  beat.elements.splice(labelIndex, 0, panel);
  assert.doesNotThrow(() => sceneSchema.parse(scene));
  const legibility = reviewScene(scene).checks.find((check) => check.id === "legibility");
  assert.equal(legibility?.status, "fail");
  assert.match(legibility?.detail ?? "", /development-label-2 contrast/);
});

test("quality control enforces the render budget", () => {
  const scene = copy(createDemoScene("A product launch"));
  const beat = scene.beats[0];
  const template = beat.elements[0];
  for (let index = 0; index < 3; index += 1) {
    beat.elements.push({ ...structuredClone(template), id: `extra-element-${index}` });
  }
  assert.doesNotThrow(() => sceneSchema.parse(scene));
  assert.equal(checkStatus(scene, "performance"), "fail");
});
