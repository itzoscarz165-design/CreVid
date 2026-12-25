import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoReply, createDemoScene } from "../shared/demo.ts";
import { formatRules, sceneFormat } from "../shared/format.ts";
import { elementBounds, flattenElements, sampleTransform } from "../shared/motion.ts";
import { createPuppetScene } from "../shared/puppet.ts";
import { reviewScene } from "../shared/quality.ts";
import { sceneSchema } from "../shared/scene.ts";
import type { Element, Scene } from "../shared/scene.ts";

type Group = Extract<Element, { type: "group" }>;

const copy = (): Scene => structuredClone(createDemoScene("Make a 36-second paper puppet short about a fox crossing a river"));

const PUPPET_PROMPTS = [
  "Make a 36-second paper puppet short about a fox crossing a river",
  "Create a paper puppet animation about a lighthouse keeper",
  "Animate a cut-out character short about a paper bird",
  "Make a puppet short about a tiny robot",
  "Make a jointed puppet video about a paper whale",
  "Create a TikTok paper puppet about a fox",
];

const leafCount = (element: Element): number =>
  element.type === "group" ? element.children.reduce((count, child) => count + leafCount(child), 0) : 1;
const keyCount = (element: Element): number =>
  element.keyframes.length + (element.type === "group" ? element.children.reduce((count, child) => count + keyCount(child), 0) : 0);

const findGroup = (scene: Scene, beatIndex: number, id: string): Group => {
  const search = (elements: Element[]): Element | undefined => {
    for (const element of elements) {
      if (element.id === id) return element;
      if (element.type === "group") {
        const nested = search(element.children);
        if (nested) return nested;
      }
    }
    return undefined;
  };
  const found = search(scene.beats[beatIndex].elements);
  assert.ok(found && found.type === "group", `${id} should be a joint`);
  return found as Group;
};

test("puppet prompts produce a jointed vertical short that passes every gate", () => {
  for (const prompt of PUPPET_PROMPTS) {
    const scene = createDemoScene(prompt);
    const report = reviewScene(scene);
    assert.equal(scene.format, "puppet", prompt);
    assert.equal(scene.aspectRatio, "9:16", prompt);
    assert.equal(scene.beats.length, 6, prompt);
    assert.equal(report.status, "passed", `${prompt}: ${JSON.stringify(report.checks)}`);
    assert.equal(report.score, 100, prompt);
  }
});

test("puppet runtime honors the request and clamps to the 24–48 second demo range", () => {
  const cases: Array<[string, number]> = [
    ["Make a 36-second paper puppet short about a fox", 36],
    ["Make a 30-second puppet short about a fox", 30],
    ["Make a 10-second puppet short about a fox", 24],
    ["Make a 90-second puppet short about a fox", 48],
    ["Make a paper puppet short about a fox", 36],
  ];
  for (const [prompt, expected] of cases) {
    const scene = createDemoScene(prompt);
    assert.equal(scene.duration, expected, prompt);
    const total = scene.beats.reduce((sum, beat) => sum + beat.duration, 0);
    assert.ok(Math.abs(total - scene.duration) < 0.01, prompt);
    const rules = formatRules("puppet");
    for (const beat of scene.beats) {
      assert.ok(beat.duration >= 2.4 && beat.duration <= rules.maxBeatDuration, `${prompt}: beat ${beat.id} is ${beat.duration}s`);
    }
  }
});

test("explicit TikTok puppet prompts add a hook, chapter tabs, and a follow CTA", () => {
  const scene = createDemoScene("Create a 36-second vertical paper puppet TikTok about a fox crossing a wall");
  assert.equal(scene.format, "puppet");
  assert.equal(scene.aspectRatio, "9:16");
  assert.ok(scene.beats[0].elements.some((element) => element.id === "b1-hook-card"));
  assert.ok(scene.beats[0].elements.some((element) => element.id === "b1-hook-title"));
  for (const index of [1, 2, 3, 5]) {
    assert.ok(scene.beats[index].elements.some((element) => element.id.endsWith("chapter-label")), `beat ${index} needs a chapter tab`);
  }
  const tag = scene.beats[5].elements.find((element) => element.id === "b6-title-tag");
  assert.ok(tag?.type === "text");
  assert.match(tag.text, /FOLLOW FOR MORE/);
  assert.equal(reviewScene(scene).status, "passed", JSON.stringify(reviewScene(scene).checks));
  const reply = createDemoReply(scene);
  assert.match(reply, /paper-2D TikTok/);
  assert.match(reply, /camera-safe hook/);
  assert.ok(reply.length <= 400, `reply is ${reply.length} characters`);

  const ordinary = createDemoScene("Create a 36-second vertical paper puppet about a fox crossing a wall");
  assert.equal(ordinary.beats[0].elements.some((element) => element.id === "b1-hook-title"), false);
  for (const wording of ["TikTok", "Reels", "Shorts", "short-form"]) {
    const variant = createPuppetScene(`Make a paper puppet for ${wording} about a fox`, "9:16");
    assert.ok(variant.beats[0].elements.some((element) => element.id === "b1-hook-title"), wording);
  }
  const wide = createPuppetScene("Make a landscape paper puppet TikTok about a fox", "16:9");
  assert.equal(wide.beats[0].elements.some((element) => element.id === "b1-hook-title"), false);
});

test("short-form hooks stay readable for long subjects and inside their render budget", () => {
  const scene = createDemoScene("Make a TikTok paper puppet about an extraordinarily long lighthouse keeper story");
  const hook = scene.beats[0].elements.find((element) => element.id === "b1-hook-title");
  assert.ok(hook?.type === "text");
  assert.ok(hook.text.length <= 48);
  assert.ok(hook.fontSize >= 28);
  const rules = formatRules("puppet");
  for (const beat of scene.beats) {
    const leaves = beat.elements.reduce((sum, element) => sum + leafCount(element), 0);
    const keys = beat.elements.reduce((sum, element) => sum + keyCount(element), 0) + (beat.camera?.length ?? 0);
    assert.ok(leaves <= rules.maxElements, `${beat.id} has ${leaves} leaves`);
    assert.ok(keys <= rules.maxKeyframes, `${beat.id} has ${keys} keys including camera`);
  }
  assert.equal(reviewScene(scene).status, "passed", JSON.stringify(reviewScene(scene).checks));
});

test("copy and short-form cards outside the zoomed camera view fail composition", () => {
  const scene = createDemoScene("Create a 36-second vertical paper puppet TikTok about a fox crossing a wall");
  const label = scene.beats[1].elements.find((element) => element.id === "b2-chapter-label");
  assert.ok(label);
  label.keyframes = label.keyframes.map((frame) => ({ ...frame, y: 90 }));
  const composition = reviewScene(scene).checks.find((check) => check.id === "composition");
  assert.equal(composition?.status, "fail");
  assert.match(composition?.detail ?? "", /leaves the camera frame/);

  const cardScene = createDemoScene("Create a 36-second vertical paper puppet TikTok about a fox crossing a wall");
  const card = cardScene.beats[1].elements.find((element) => element.id === "b2-chapter-card");
  assert.ok(card);
  card.keyframes = card.keyframes.map((frame) => ({ ...frame, x: 280 }));
  const cardComposition = reviewScene(cardScene).checks.find((check) => check.id === "composition");
  assert.equal(cardComposition?.status, "fail");
  assert.match(cardComposition?.detail ?? "", /b2-chapter-card leaves the camera frame/);
});

test("short-form motion adds anticipation and a damped landing without changing ordinary keys", () => {
  const ordinary = createPuppetScene("Create a 36-second vertical paper puppet about a fox crossing a wall", "9:16");
  const tiktok = createPuppetScene("Create a 36-second vertical paper puppet TikTok about a fox crossing a wall", "9:16");
  const landscape = createPuppetScene("Create a 36-second landscape paper puppet TikTok about a fox crossing a wall", "16:9");
  const wide = createPuppetScene("Create a 36-second landscape paper puppet about a fox crossing a wall", "16:9");
  assert.deepEqual(landscape.beats[4].elements, wide.beats[4].elements, "TikTok wording must not alter landscape motion");
  assert.deepEqual(landscape.beats[5].elements, wide.beats[5].elements, "TikTok wording must not alter landscape landing");

  const ordinaryLeap = findGroup(ordinary, 4, "b5-puppet");
  const tiktokLeap = findGroup(tiktok, 4, "b5-puppet");
  assert.deepEqual(ordinaryLeap.keyframes, createPuppetScene("Make a 36-second paper puppet about a fox", "9:16").beats[4].elements.find((element) => element.id === "b5-puppet")?.keyframes);
  const crouchTime = tiktok.beats[4].duration * 0.08;
  const ordinaryY = sampleTransform(ordinaryLeap.keyframes, crouchTime).y;
  const crouchY = sampleTransform(tiktokLeap.keyframes, crouchTime).y;
  assert.ok(crouchY > ordinaryY + 5, `expected a crouch, got ${crouchY} vs ${ordinaryY}`);
  const arcTime = tiktok.beats[4].duration * 0.5;
  assert.ok(sampleTransform(tiktokLeap.keyframes, arcTime).y < ordinaryY - 100, "the crouch must resolve into a full leap");

  const landing = findGroup(tiktok, 5, "b6-puppet");
  const restY = sampleTransform(landing.keyframes, tiktok.beats[5].duration).y;
  const samples = Array.from({ length: 25 }, (_, index) => sampleTransform(landing.keyframes, (tiktok.beats[5].duration * index) / 24).y - restY);
  assert.ok(Math.max(...samples) > 2, "landing needs a compression");
  assert.ok(Math.min(...samples) < -2, "landing needs a rebound");
  assert.ok(Math.abs(samples.at(-1)!) < 0.001, "landing must resolve at rest");
  assert.equal(reviewScene(tiktok).status, "passed", JSON.stringify(reviewScene(tiktok).checks));
});

test("the rig is built from nested joints with local part offsets", () => {
  const scene = copy();
  for (const [index, beat] of scene.beats.entries()) {
    const ids = beat.elements.map((element) => element.id);
    const rootId = ids.find((id) => id.endsWith("puppet"));
    assert.ok(rootId, `${beat.id} needs a puppet root joint`);
    const puppet = findGroup(scene, index, rootId!);
    assert.ok(puppet.children.length >= 6, `${beat.id} rig has ${puppet.children.length} parts`);

    const joints = puppet.children.filter((child): child is Group => child.type === "group");
    assert.ok(joints.length >= 5, `${beat.id} needs jointed limbs`);

    const head = findGroup(scene, index, `${headPrefix(beat.id)}head`);
    const eye = head.children.find((child) => child.id.endsWith("eye-left"));
    assert.ok(eye && eye.type === "circle");
    assert.ok(eye.keyframes.every((frame) => frame.y < 0), "eyes sit above the head pivot");

    // A shoulder joint carries its part to the side of the pivot, in joint-local space.
    const arm = findGroup(scene, index, `${headPrefix(beat.id)}arm-left`);
    const part = arm.children[0];
    assert.ok(part.keyframes.every((frame) => frame.x < 0), "the arm part sits left of its pivot");
  }
});

test("every shot has nested elbow and knee joints", () => {
  const scene = copy();
  for (const [index, beat] of scene.beats.entries()) {
    const prefix = headPrefix(beat.id);
    for (const side of ["left", "right"]) {
      const forearm = findGroup(scene, index, `${prefix}arm-${side}-forearm`);
      const shin = findGroup(scene, index, `${prefix}leg-${side}-shin`);
      assert.ok(forearm.keyframes.length >= 2, `${beat.id} needs an elbow timeline`);
      assert.ok(shin.keyframes.length >= 2, `${beat.id} needs a knee timeline`);
      assert.ok(forearm.children.some((child) => child.id.endsWith("hand")), `${beat.id} needs a hand`);
      assert.ok(shin.children.some((child) => child.id.endsWith("foot")), `${beat.id} needs a foot`);
    }
  }
});

test("the walk moves the whole rig and alternates its secondary joints in both aspects", () => {
  for (const aspect of ["9:16", "16:9"] as const) {
    const scene = createPuppetScene("Make a 36-second paper puppet about a fox", aspect);
    const root = findGroup(scene, 2, "b3-puppet");
    const first = root.keyframes[0];
    const last = root.keyframes[root.keyframes.length - 1];
    assert.ok(last.x - first.x > 100, `${aspect} walk should travel horizontally, not only drift scenery`);

    for (const [leftId, rightId] of [
      ["b3-arm-left-forearm", "b3-arm-right-forearm"],
      ["b3-leg-left-shin", "b3-leg-right-shin"],
    ]) {
      const left = findGroup(scene, 2, leftId);
      const right = findGroup(scene, 2, rightId);
      assert.equal(left.keyframes.length, right.keyframes.length, `${aspect} ${leftId} timeline alignment`);
      const leftRotations = left.keyframes.map((frame) => frame.rotation);
      const rightRotations = right.keyframes.map((frame) => frame.rotation);
      assert.ok(Math.max(...leftRotations.map(Math.abs)) > 10, `${aspect} ${leftId} should bend`);
      assert.ok(Math.max(...rightRotations.map(Math.abs)) > 10, `${aspect} ${rightId} should bend`);
      left.keyframes.forEach((frame, index) => {
        assert.equal(frame.at, right.keyframes[index].at, `${aspect} ${leftId} key times`);
        assert.ok(
          Math.abs(frame.rotation) < 0.001 || Math.abs(right.keyframes[index].rotation) < 0.001,
          `${aspect} ${leftId} and ${rightId} should not bend together at ${frame.at}s`,
        );
      });
    }
  }
});

test("the articulated feet clear the wall at mid-leap in both aspects", () => {
  for (const aspect of ["9:16", "16:9"] as const) {
    const scene = createPuppetScene("Make a 36-second paper puppet about a fox", aspect);
    const beat = scene.beats[4];
    for (const progress of [0.5, 0.55]) {
      const time = beat.duration * progress;
      const leaves = flattenElements(beat.elements, time);
      const wall = leaves.find((leaf) => leaf.element.id === "b5-wall-gone");
      assert.ok(wall, `${aspect} leap needs its wall`);
      const wallTop = elementBounds(wall.element, wall.transform).top;
      const feet = leaves.filter((leaf) => leaf.element.id.endsWith("-foot"));
      assert.equal(feet.length, 2, `${aspect} leap needs two feet`);
      for (const foot of feet) {
        const bounds = elementBounds(foot.element, foot.transform);
        assert.ok(bounds.bottom <= wallTop, `${aspect} ${foot.element.id} is behind the wall at ${progress}`);
      }
    }
  }
});

/** Every shot prefixes its ids with the beat's own short namespace. */
function headPrefix(beatId: string): string {
  const names: Record<string, string> = { arrival: "b1-", idea: "b2-", walk: "b3-", wall: "b4-", leap: "b5-", settle: "b6-" };
  return names[beatId];
}

test("every shot is framed by its own camera and the camera moves", () => {
  const scene = copy();
  for (const beat of scene.beats) {
    assert.ok(beat.camera && beat.camera.length >= 3, `${beat.id} needs a camera`);
    const first = beat.camera![0];
    const moved = beat.camera!.some((frame) => frame.x !== first.x || frame.y !== first.y || frame.scale !== first.scale);
    assert.ok(moved, `${beat.id} camera never moves`);
    for (const frame of beat.camera!) {
      assert.ok(frame.scale >= 1, `${beat.id} zooms out past the stage`);
      assert.ok(frame.at >= 0 && frame.at <= beat.duration + 0.01, `${beat.id} camera key past the beat`);
    }
  }
});

test("a joint that does not reach its pivot fails the composition gate", () => {
  const scene = copy();
  const arm = findGroup(scene, 0, "b1-arm-left");
  const part = arm.children[0];
  part.keyframes = part.keyframes.map((frame) => ({ ...frame, x: frame.x - 220 }));
  const composition = reviewScene(scene).checks.find((check) => check.id === "composition");
  assert.equal(composition?.status, "fail");
  assert.match(composition?.detail ?? "", /leaves a gap at its pivot/);
});

test("camera keys are reviewed at keyframes and between them", () => {
  const outside = copy();
  const frames = outside.beats[2].camera!;
  frames[frames.length - 1] = { ...frames[frames.length - 1], x: 40 };
  const outsideReport = reviewScene(outside).checks.find((check) => check.id === "composition");
  assert.equal(outsideReport?.status, "fail");
  assert.match(outsideReport?.detail ?? "", /camera reveals empty stage/);

  const zoomOut = copy();
  zoomOut.beats[1].camera = zoomOut.beats[1].camera!.map((frame) => ({ ...frame, scale: 0.9 }));
  const zoomReport = reviewScene(zoomOut).checks.find((check) => check.id === "composition");
  assert.equal(zoomReport?.status, "fail");
  assert.match(zoomReport?.detail ?? "", /zooms out past the stage/);
});

test("cut-out sprites must be local assets and still pass the gates", () => {
  const scene = copy();
  scene.beats[0].elements.push({
    id: "b1-stamp",
    type: "sprite",
    src: "/assets/crevid-mark.png",
    width: 200,
    height: 200,
    keyframes: [
      { at: 0, x: 220, y: 220, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
      { at: 3, x: 232, y: 226, scale: 1.04, opacity: 1, rotation: 3, ease: "ease-out" },
      { at: scene.beats[0].duration, x: 240, y: 230, scale: 1.06, opacity: 1, rotation: 4, ease: "ease-out" },
    ],
  });
  assert.equal(sceneSchema.safeParse(scene).success, true);
  assert.equal(reviewScene(scene).status, "passed");

  for (const src of ["https://example.com/art.png", "/assets/../secret.png", "assets/art.png", "/assets/art.gif"]) {
    const broken = copy();
    broken.beats[0].elements.push({
      id: "b1-bad",
      type: "sprite",
      src,
      width: 100,
      height: 100,
      keyframes: [
        { at: 0, x: 200, y: 200, scale: 1, opacity: 1, rotation: 0, ease: "linear" },
        { at: 2, x: 210, y: 210, scale: 1, opacity: 1, rotation: 0, ease: "ease-out" },
      ],
    });
    assert.equal(sceneSchema.safeParse(broken).success, false, src);
  }
});

test("puppet scenes honor the format budget for elements, keys and joint depth", () => {
  for (const prompt of PUPPET_PROMPTS) {
    const scene = createDemoScene(prompt);
    for (const beat of scene.beats) {
      const leaves = beat.elements.reduce((sum, element) => sum + leafCount(element), 0);
      const keys = beat.elements.reduce((sum, element) => sum + keyCount(element), 0);
      assert.ok(leaves <= 40, `${prompt} ${beat.id} has ${leaves} parts`);
      assert.ok(keys <= 240, `${prompt} ${beat.id} has ${keys} keyframes`);
      assert.ok(beat.elements.every((element) => element.id.length <= 40), `${prompt} ${beat.id} has an over-long id`);
    }
    const ids = scene.beats.flatMap((beat) => beat.elements.map((element) => element.id));
    assert.equal(new Set(ids).size, ids.length, `${prompt} repeats an element id`);
    assert.equal(sceneSchema.safeParse(scene).success, true);
  }
});

test("the same short also works on a landscape stage", () => {
  const scene = createDemoScene("Make a landscape 36-second paper puppet short about a fox");
  assert.equal(scene.aspectRatio, "16:9");
  assert.equal(scene.format, "puppet");
  assert.equal(scene.beats.length, 6);
  assert.equal(reviewScene(scene).status, "passed", JSON.stringify(reviewScene(scene).checks));
  const explicit = createPuppetScene("Make a puppet short about a fox", "16:9");
  assert.equal(explicit.aspectRatio, "16:9");
  assert.equal(reviewScene(explicit).status, "passed");
});

test("non-puppet prompts keep their own formats", () => {
  const spot = createDemoScene("Create a 12-second product launch for a creative app");
  assert.equal(sceneFormat(spot), "spot");
  assert.equal(spot.aspectRatio, "16:9");
  assert.equal(spot.beats.length, 3);

  const paper = createDemoScene("Make a 20-second paper-cut short about starting something new");
  assert.equal(paper.format, "paper");
  assert.equal(paper.aspectRatio, "9:16");
  assert.equal(paper.beats.length, 4);
  assert.equal(reviewScene(paper).status, "passed");
});

test("the demo reply describes the puppet short honestly", () => {
  const scene = createDemoScene("Make a 36-second paper puppet short about a fox crossing a river");
  const reply = createDemoReply(scene);
  assert.match(reply, /built-in puppet demo/);
  assert.match(reply, /36\.0s vertical cut-out short/);
  assert.match(reply, /6 shots/);
  assert.match(reply, /jointed limbs/);
  assert.ok(reply.length <= 400, `reply is ${reply.length} characters`);
});
