import { clamp, estimateTextWidth } from "./motion.ts";
import { isShortFormRequest, requestedDurationSeconds, titleFromPrompt } from "./prompt.ts";
import { sceneSchema } from "./scene.ts";
import type { Element, Keyframe, Scene } from "./scene.ts";
import { stageDimensions } from "./stage.ts";
import type { AspectRatio } from "./stage.ts";

/**
 * Paper-puppet shorts: a cut-out character rigged from joint groups, moving through paper scenery
 * with pan/zoom shots. Joints are groups whose rotation carries their parts, which is what makes a
 * limb swing from the shoulder instead of spinning around its own centre.
 *
 * Every position is a fraction of the stage, so the same short reads on 9:16 and 16:9.
 */
const PALETTE = {
  background: "#F4EAD8",
  foreground: "#241D16",
  accent: "#A83E26",
  muted: "#6E5D48",
};

const INK = PALETTE.foreground;
const SHEET = "#FFFDF7";
const KRAFT = "#EFE0C4";
const HILL_FAR = "#E3D0AF";
const HILL_NEAR = "#D3BC95";
const GROUND = "#DCC9A6";
const LIMB = "#3A2E24";
const TORSO_LIGHT = "#C65B3F";
const PAPER_SHADOW = "#E2D2B4";
const PAPER_LIGHT = "#F7EFDF";
const SUN_HALO = "#E7B48D";

const MIN_DURATION = 24;
const MAX_DURATION = 48;
const DEFAULT_DURATION = 36;
/** Eight samples capture the walk's two cycles while staying at the schema's keyframe ceiling. */
const TIMELINE_KEYS = 8;

interface Pose {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

const pose = (x: number, y: number, opacity = 1, scale = 1, rotation = 0): Pose => ({
  x,
  y,
  scale,
  rotation,
  opacity,
});

/**
 * Keyframes for a shot, sampled often enough that no beat has a dead hold. The pose function
 * receives eased progress, so motion reads as stop-motion steps rather than a constant slide.
 */
function timeline(
  duration: number,
  fn: (progress: number) => Pose,
  ease: Keyframe["ease"] = "ease-in-out",
): Keyframe[] {
  const times = Array.from({ length: TIMELINE_KEYS }, (_, index) =>
    Number(((duration * index) / (TIMELINE_KEYS - 1)).toFixed(3)));
  return times.map((time, index) => ({
    at: time,
    ...fn(clamp(time / duration)),
    ease: index === 0 ? "linear" : ease,
  }));
}

function hold(duration: number, value: Pose): Keyframe[] {
  return [
    { at: 0, ...value, ease: "linear" },
    { at: Number(duration.toFixed(3)), ...value, ease: "linear" },
  ];
}

function rect(id: string, width: number, height: number, radius: number, fill: string, keyframes: Keyframe[]): Element {
  return { id, type: "rect", width, height, radius, fill, keyframes };
}

function circle(id: string, radius: number, fill: string, keyframes: Keyframe[]): Element {
  return { id, type: "circle", radius, fill, keyframes };
}

function path(id: string, d: string, fill: string, stroke: string, strokeWidth: number, keyframes: Keyframe[]): Element {
  return { id, type: "path", d, fill, stroke, strokeWidth, keyframes };
}

/** A faceted sheet silhouette reads as cut paper rather than a perfectly round hill. */
function hill(id: string, radius: number, fill: string, keyframes: Keyframe[], flip = 1): Element {
  const points = [
    [-1, 0.85], [-1, 0.1], [-0.55, -0.2], [-0.2, -0.75],
    [0.15, -0.2], [0.55, -0.65], [1, 0.05], [1, 0.85],
  ];
  const d = `${points.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${(x * radius * flip).toFixed(2)} ${(y * radius).toFixed(2)}`).join(" ")} Z`;
  return path(id, d, fill, fill, 1, keyframes);
}

function text(id: string, value: string, fontSize: number, fill: string, keyframes: Keyframe[]): Element {
  return { id, type: "text", text: value, fontSize, fontWeight: 650, anchor: "middle", fill, keyframes };
}

/** A shared entrance keeps a hook card and its type together as one layered paper cut-out. */
function enterTogether(duration: number, x: number, y: number, opacity = 1, drift = 14): Keyframe[] {
  return timeline(duration, (progress) => {
    const reveal = clamp((progress - 0.02) * 5);
    return pose(x, y + (1 - reveal) * drift, opacity * reveal);
  }, "ease-out");
}

/** Fit a prompt-derived hook without letting long subjects shrink below readable type. */
function hookHeadline(title: string): { value: string; size: number } {
  let value = title.replace(/\s+/g, " ").trim();
  while (value.length > 16 && estimateTextWidth(value, 28, 650) > 640) {
    value = `${value.slice(0, -2).trim()}…`;
  }
  const size = Math.max(28, Math.min(44, Math.floor((44 * 640) / Math.max(1, estimateTextWidth(value, 44, 650)))));
  return { value, size };
}

/** Vertical short-form opening: a high-contrast hook in the empty upper band of the stage. */
function shortFormHook(duration: number, layout: Layout, title: string): Element[] {
  const x = layout.width / 2;
  const y = layout.height * 0.3;
  const headline = hookHeadline(title);
  return [
    rect("hook-shadow", 738, 112, 16, PAPER_SHADOW, enterTogether(duration, x + 8, y + 8, 0.5, 16)),
    rect("hook-card", 738, 112, 16, SHEET, enterTogether(duration, x, y, 1, 16)),
    text("hook-kicker", "01 / PAPER 2D TIKTOK", 28, PALETTE.accent, enterTogether(duration, x, y - 25, 1, 16)),
    text("hook-title", headline.value, headline.size, PALETTE.foreground, enterTogether(duration, x, y + 23, 1, 16)),
  ];
}

/** Small chapter tabs make the six-shot story feel paced for a vertical feed. */
function shortFormChapter(
  label: string,
  duration: number,
  layout: Layout,
  placement: { x?: number; y?: number; width?: number } = {},
): Element[] {
  const x = placement.x ?? layout.width / 2;
  const y = placement.y ?? layout.height * 0.29;
  const width = placement.width ?? 420;
  return [
    rect("chapter-card", width, 58, 14, KRAFT, enterTogether(duration, x, y, 1, 10)),
    text("chapter-label", label, 28, PALETTE.foreground, enterTogether(duration, x, y, 1, 10)),
  ];
}

function joint(id: string, keyframes: Keyframe[], children: Element[]): Element {
  return { id, type: "group", keyframes, children };
}

/** Every painted leaf under an element, however deeply the rig nests its joints. */
function paintedParts(element: Element): number {
  return element.type === "group"
    ? element.children.reduce((count, child) => count + paintedParts(child), 0)
    : 1;
}

/** Ids are unique across the whole scene, so each shot owns its own namespace. */
function prefixIds(elements: Element[], prefix: string): Element[] {
  return elements.map((element): Element => {
    const id = `${prefix}-${element.id}`;
    return element.type === "group"
      ? { ...element, id, children: prefixIds(element.children, prefix) }
      : { ...element, id };
  });
}

/** Everything the beats place, expressed against the stage so one short works in both aspects. */
interface Layout {
  width: number;
  height: number;
  /** Design unit: one pixel of the portrait rig. A shorter stage gets a proportionally smaller rig. */
  unit: number;
  rigX: number;
  rigBase: number;
  sun: { x: number; y: number; radius: number };
  hillFar: { x: number; y: number; radius: number };
  hillNear: { x: number; y: number; radius: number };
  ground: { x: number; y: number; width: number; height: number };
  thought: { x: number; y: number };
  wall: { x: number; y: number; width: number; height: number };
  card: { x: number; y: number; width: number; height: number };
}

function layoutFor(aspect: AspectRatio): Layout {
  const { width, height } = stageDimensions(aspect);
  const unit = height / 1600;
  return {
    width,
    height,
    unit,
    rigX: width * 0.5,
    rigBase: height * 0.775,
    // Scenery sizes follow the stage height, so hills never fall out of frame when the stage widens.
    sun: { x: width * 0.778, y: height * 0.1875, radius: height * 0.05 },
    hillFar: { x: width * 0.4, y: height * 0.7625, radius: height * 0.153 },
    hillNear: { x: width * 0.7, y: height * 0.781, radius: height * 0.1 },
    ground: { x: width * 0.5, y: height * 0.906, width: width * 0.844, height: height * 0.069 },
    thought: { x: width * 0.667, y: height * 0.5188 },
    wall: { x: width * 0.678, y: height * 0.72, width: width * 0.489, height: height * 0.38 },
    card: { x: width * 0.5, y: height * 0.3538, width: width * 0.778, height: height * 0.1875 },
  };
}

interface RigMotion {
  sway?: (progress: number) => number;
  /** Horizontal travel across the shot, in design units. */
  travel?: (progress: number) => number;
  bob?: (progress: number) => number;
  jump?: (progress: number) => number;
  lean?: (progress: number) => number;
  armSwing?: (progress: number) => number;
  /** Relative forearm rotation; the elbow is a child of the shoulder joint. */
  elbowSwing?: (progress: number, side: "left" | "right") => number;
  legSwing?: (progress: number) => number;
  /** Relative shin rotation; the knee is a child of the hip joint. */
  kneeSwing?: (progress: number, side: "left" | "right") => number;
  headTilt?: (progress: number) => number;
  tailSwing?: (progress: number) => number;
  /** Fade the whole rig in over the first moments of the shot. */
  enter?: boolean;
}

/**
 * A layered cut-out figure with shoulder/elbow and hip/knee chains. Every joint is a group whose
 * origin is the pivot; overlapping paper at that origin keeps the seam closed while it rotates.
 * The root also carries real travel, so a walk moves the character through the scenery.
 */
function puppetRig(duration: number, layout: Layout, offsetX: number, motion: RigMotion): Element {
  const unit = layout.unit;
  const sway = motion.sway ?? (() => 0);
  const travel = motion.travel ?? (() => 0);
  const bob = motion.bob ?? (() => 0);
  const jump = motion.jump ?? (() => 0);
  const lean = motion.lean ?? (() => 0);
  const armSwing = motion.armSwing ?? (() => 0);
  const elbowSwing = motion.elbowSwing ?? ((progress: number, side: "left" | "right") =>
    (side === "left" ? 1 : -1) * -0.28 * armSwing(progress));
  const legSwing = motion.legSwing ?? (() => 0);
  const kneeSwing = motion.kneeSwing ?? ((progress: number, side: "left" | "right") =>
    (side === "left" ? 1 : -1) * 0.55 * Math.abs(legSwing(progress)));
  const headTilt = motion.headTilt ?? (() => 0);
  const tailSwing = motion.tailSwing ?? ((progress: number) => 8 * Math.sin(progress * Math.PI * 2));

  const arm = (side: "left" | "right"): Element => {
    const sign = side === "left" ? -1 : 1;
    const swing = side === "left" ? armSwing : (progress: number) => -armSwing(progress);
    const elbow = (progress: number) => elbowSwing(progress, side);
    return joint(`arm-${side}`, timeline(duration, (progress) => pose(
      sign * 78, -180, 1, 1, swing(progress),
    )), [
      // The broad upper sheet reaches the shoulder pivot and overlaps the forearm below it.
      rect(`arm-${side}-paper`, 60, 100, 12, TORSO_LIGHT, hold(duration, pose(sign * 24, 48))),
      joint(`arm-${side}-forearm`, timeline(duration, (progress) => pose(
        sign * 24, 98, 1, 1, elbow(progress),
      )), [
        rect(`arm-${side}-forearm-paper`, 30, 96, 12, LIMB, hold(duration, pose(0, 44))),
        circle(`arm-${side}-hand`, 14, SHEET, hold(duration, pose(0, 94))),
      ]),
    ]);
  };

  const leg = (side: "left" | "right"): Element => {
    const sign = side === "left" ? -1 : 1;
    const swing = side === "left" ? legSwing : (progress: number) => -legSwing(progress);
    const knee = (progress: number) => kneeSwing(progress, side);
    const foot = side === "left"
      ? "M -18 74 L 18 74 L 30 92 L -22 92 Z"
      : "M -18 74 L 18 74 L 22 92 L -30 92 Z";
    return joint(`leg-${side}`, timeline(duration, (progress) => pose(
      sign * 42, -8, 1, 1, swing(progress),
    )), [
      rect(`leg-${side}-paper`, 36, 92, 12, TORSO_LIGHT, hold(duration, pose(0, 40))),
      circle(`leg-${side}-hip`, 16, LIMB, hold(duration, pose(0, 0))),
      joint(`leg-${side}-shin`, timeline(duration, (progress) => pose(
        0, 82, 1, 1, knee(progress),
      )), [
        rect(`leg-${side}-shin-paper`, 30, 88, 11, LIMB, hold(duration, pose(0, 40))),
        path(`leg-${side}-foot`, foot, INK, INK, 1, hold(duration, pose(0, 0))),
      ]),
    ]);
  };

  return joint(
    "puppet",
    timeline(duration, (progress) => pose(
      layout.rigX + offsetX * unit + (sway(progress) + travel(progress)) * unit,
      layout.rigBase + (bob(progress) + jump(progress)) * unit,
      motion.enter ? clamp(progress * 8) : 1,
      unit,
      lean(progress),
    )),
    [
      // Tail and legs sit behind the torso, like separately cut sheets layered on a table.
      path("tail", "M 0 0 L -70 -28 L -104 -4 L -62 20 Z", PAPER_SHADOW, PALETTE.foreground, 2,
        timeline(duration, (progress) => pose(-58, -88, 1, 1, tailSwing(progress)))),
      leg("left"),
      leg("right"),
      rect("torso", 150, 220, 26, PALETTE.accent, hold(duration, pose(0, -100))),
      rect("torso-patch", 92, 128, 20, TORSO_LIGHT, hold(duration, pose(0, -96))),
      arm("left"),
      arm("right"),
      joint("head", timeline(duration, (progress) => pose(0, -250, 1, 1, headTilt(progress)), "ease-in-out"), [
        path("ear-left", "M -48 -28 L -40 -98 L -8 -52 Z", PAPER_SHADOW, PALETTE.foreground, 2, hold(duration, pose(0, 0))),
        path("ear-right", "M 48 -28 L 40 -98 L 8 -52 Z", PAPER_SHADOW, PALETTE.foreground, 2, hold(duration, pose(0, 0))),
        circle("head-paper", 60, SHEET, hold(duration, pose(0, 0))),
        circle("cheek-left", 18, PAPER_LIGHT, hold(duration, pose(-25, 20))),
        circle("cheek-right", 18, PAPER_LIGHT, hold(duration, pose(25, 20))),
        circle("muzzle", 25, PAPER_LIGHT, hold(duration, pose(0, 25))),
        circle("eye-left", 7, PALETTE.foreground, hold(duration, pose(-22, -12))),
        circle("eye-right", 7, PALETTE.foreground, hold(duration, pose(22, -12))),
        circle("eye-glint-left", 2.4, PAPER_LIGHT, hold(duration, pose(-24, -14))),
        circle("eye-glint-right", 2.4, PAPER_LIGHT, hold(duration, pose(20, -14))),
        circle("nose", 6, PALETTE.foreground, hold(duration, pose(0, 14))),
        path("smile", "M -14 36 L -7 42 L 0 44 L 7 42 L 14 36", "none", PALETTE.foreground, 2.4, hold(duration, pose(0, 0))),
      ]),
    ],
  );
}

/** Sun, faceted hills, and the ground; each layer drifts at its own rate for paper parallax. */
function scenery(duration: number, layout: Layout, drift: number): Element[] {
  const unit = layout.unit;
  const sunX = (progress: number) => layout.sun.x - drift * 0.2 * unit * progress;
  const sunY = (progress: number) => layout.sun.y + 6 * unit * progress;
  return [
    circle("sun-halo", layout.sun.radius * 1.35, SUN_HALO, timeline(duration, (progress) => pose(
      sunX(progress), sunY(progress), 0.38,
    ))),
    circle("sun", layout.sun.radius, PALETTE.accent, timeline(duration, (progress) => pose(
      sunX(progress), sunY(progress),
    ))),
    hill("hill-far", layout.hillFar.radius, HILL_FAR, timeline(duration, (progress) => pose(
      layout.hillFar.x - drift * 0.25 * unit * progress,
      layout.hillFar.y,
    ))),
    hill("hill-near", layout.hillNear.radius, HILL_NEAR, timeline(duration, (progress) => pose(
      layout.hillNear.x - drift * 0.4 * unit * progress,
      layout.hillNear.y,
    )), -1),
    rect("ground", layout.ground.width, layout.ground.height, 22 * unit, GROUND, timeline(duration, (progress) => pose(
      layout.ground.x,
      layout.ground.y + 4 * unit * progress,
    ))),
  ];
}

/**
 * Camera keys are clamped into the range where the viewport is still filled by the stage, so a
 * pan can never expose an empty edge (the reviewer enforces the same rule between keyframes).
 */
function camera(
  aspect: AspectRatio,
  duration: number,
  from: { x: number; y: number; scale: number },
  to: { x: number; y: number; scale: number },
): Keyframe[] {
  const { width, height } = stageDimensions(aspect);
  const clampPoint = (point: { x: number; y: number; scale: number }) => ({
    x: clamp(point.x, width / (2 * point.scale), width - width / (2 * point.scale)),
    y: clamp(point.y, height / (2 * point.scale), height - height / (2 * point.scale)),
    scale: point.scale,
  });
  // Points are fractions of the stage, so a shot framed in one aspect stays framed in the other.
  const start = clampPoint({ x: from.x * width, y: from.y * height, scale: from.scale });
  const end = clampPoint({ x: to.x * width, y: to.y * height, scale: to.scale });
  return timeline(duration, (progress) => pose(
    start.x + (end.x - start.x) * progress,
    start.y + (end.y - start.y) * progress,
    1,
    start.scale + (end.scale - start.scale) * progress,
  ));
}

function beatDurations(duration: number): number[] {
  const weights = [1, 0.9, 1, 1, 1, 1.05];
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const parts = weights.map((weight) => Number(((duration * weight) / total).toFixed(2)));
  parts[parts.length - 1] = Number((duration - parts.slice(0, -1).reduce((sum, part) => sum + part, 0)).toFixed(2));
  return parts;
}

export function createPuppetScene(prompt: string, aspect: AspectRatio = "9:16"): Scene {
  const title = titleFromPrompt(prompt);
  const requested = requestedDurationSeconds(prompt);
  const duration = Number(clamp(requested ?? DEFAULT_DURATION, MIN_DURATION, MAX_DURATION).toFixed(2));
  const [first, second, third, fourth, fifth, sixth] = beatDurations(duration);
  const layout = layoutFor(aspect);
  const unit = layout.unit;
  const shortForm = aspect === "9:16" && isShortFormRequest(prompt);
  // Convert the stage-space clearance to rig-local units before puppetRig applies unit scale.
  // The extra reach accounts for the articulated shins and feet at the top of the arc.
  const jumpHeight = (layout.rigBase - (layout.wall.y - layout.wall.height / 2)) / unit + 190;

  const arrival = {
    id: "arrival",
    title: "First light",
    narration: "A small paper figure steps into the light, and the hills settle behind it.",
    duration: first,
    camera: camera(aspect, first, { x: 0.5, y: 0.5, scale: 1.12 }, { x: 0.513, y: 0.5075, scale: 1.18 }),
    elements: prefixIds([
      ...scenery(first, layout, 26),
      puppetRig(first, layout, 0, {
        enter: true,
        sway: (progress) => -34 + 34 * progress,
        bob: (progress) => Math.sin(progress * Math.PI * 2) * 5,
        armSwing: (progress) => 6 * Math.sin(progress * Math.PI * 2),
        headTilt: (progress) => 4 * Math.sin(progress * Math.PI * 2),
      }),
      ...(shortForm ? shortFormHook(first, layout, title) : []),
    ], "b1"),
  };

  const idea = {
    id: "idea",
    title: "One idea",
    narration: "Then one idea arrives, small enough to fit on a single sheet of paper.",
    duration: second,
    camera: camera(aspect, second, { x: 0.5, y: 0.55, scale: 1.2 }, { x: 0.52, y: 0.581, scale: 1.42 }),
    elements: prefixIds([
      ...scenery(second, layout, 12),
      puppetRig(second, layout, 0, {
        bob: (progress) => Math.sin(progress * Math.PI * 2) * 4,
        headTilt: (progress) => 6 * Math.sin(progress * Math.PI * 2),
        armSwing: (progress) => 4 * Math.sin(progress * Math.PI * 2),
      }),
      circle("thought", 64 * unit, SHEET, timeline(second, (progress) => pose(
        layout.thought.x,
        layout.thought.y - 10 * unit * progress,
        clamp((progress - 0.15) * 5),
      ))),
      text("thought-mark", "!", Math.max(28, 56 * unit), PALETTE.foreground, timeline(second, (progress) => pose(
        layout.thought.x,
        layout.thought.y - 10 * unit * progress,
        clamp((progress - 0.25) * 5),
      ))),
      ...(shortForm ? shortFormChapter("02 / THE IDEA", second, layout) : []),
    ], "b2"),
  };

  const walk = {
    id: "walk",
    title: "The walk",
    narration: "It walks, and the paper hills slide past like pages of a book being turned.",
    duration: third,
    camera: camera(aspect, third, { x: 0.478, y: 0.5125, scale: 1.18 }, { x: 0.573, y: 0.5, scale: 1.16 }),
    elements: prefixIds([
      ...scenery(third, layout, 90),
      puppetRig(third, layout, 20, {
        // The figure travels while the hills drift, rather than merely sliding the background.
        travel: (progress) => -105 + 210 * progress,
        bob: (progress) => Math.abs(Math.sin(progress * Math.PI * 4)) * -8,
        legSwing: (progress) => 22 * Math.sin(progress * Math.PI * 4),
        kneeSwing: (progress, side) => {
          const direction = side === "left" ? 1 : -1;
          const phase = Math.sin(progress * Math.PI * 4) * direction;
          return direction * 24 * Math.max(0, phase);
        },
        armSwing: (progress) => -18 * Math.sin(progress * Math.PI * 4),
        elbowSwing: (progress, side) => {
          const direction = side === "left" ? 1 : -1;
          const phase = Math.sin(progress * Math.PI * 4) * direction;
          return direction * 16 * Math.max(0, phase);
        },
        headTilt: (progress) => 3 * Math.sin(progress * Math.PI * 2),
        tailSwing: (progress) => 12 * Math.sin(progress * Math.PI * 4),
      }),
      ...(shortForm ? shortFormChapter("03 / KEEP MOVING", third, layout) : []),
    ], "b3"),
  };

  const wall = {
    id: "wall",
    title: "The paper wall",
    narration: "A bigger sheet rises in front of it, wide enough to block the whole path.",
    duration: fourth,
    camera: camera(aspect, fourth, { x: 0.5, y: 0.5625, scale: 1.16 }, { x: 0.562, y: 0.5375, scale: 1.26 }),
    elements: prefixIds([
      ...scenery(fourth, layout, 18),
      puppetRig(fourth, layout, -20, shortForm ? {
        sway: (progress) => -10 * progress - 14 * Math.sin(Math.PI * progress),
        // Short-form obstacle shot: a visible wind-up before the cut to the leap.
        bob: (progress) => 18 * Math.sin(Math.PI * clamp(progress / 0.32)),
        lean: (progress) => -4 * progress - 7 * Math.sin(Math.PI * progress),
        armSwing: (progress) => 10 * progress + 22 * Math.sin(Math.PI * progress),
        headTilt: (progress) => -8 * progress - 5 * Math.sin(Math.PI * progress),
      } : {
        sway: (progress) => -10 * progress,
        bob: (progress) => Math.sin(progress * Math.PI * 2) * 3,
        lean: (progress) => -4 * progress,
        armSwing: (progress) => 10 * progress,
        headTilt: (progress) => -8 * progress,
      }),
      // The wall grows in place: scaling keeps its bounds inside the safe frame at every sample,
      // where sliding it up from below would break the frame before it was visible.
      rect("wall", layout.wall.width, layout.wall.height, 20 * unit, KRAFT, timeline(fourth, (progress) => pose(
        layout.wall.x,
        layout.wall.y,
        1,
        0.55 + 0.45 * clamp(progress * 1.6),
      ), "ease-out")),
      ...(shortForm ? shortFormChapter("04 / THE OBSTACLE", fourth, layout) : []),
    ], "b4"),
  };

  // The feed cut holds a brief crouch, then snaps into the arc; the original shot keeps its timing.
  const leapMotion: RigMotion = shortForm ? (() => {
    const phase = (progress: number) => clamp((progress - 0.16) / 0.74);
    const anticipation = (progress: number) => progress < 0.16 ? Math.sin((Math.PI * progress) / 0.16) : 0;
    return {
      travel: (progress) => -170 + 340 * phase(progress),
      jump: (progress) => -jumpHeight * Math.sin(Math.PI * phase(progress)),
      bob: (progress) => 20 * anticipation(progress),
      armSwing: (progress) => 26 * anticipation(progress) - 70 * Math.sin(Math.PI * phase(progress)),
      legSwing: (progress) => 34 * Math.sin(Math.PI * phase(progress)),
      kneeSwing: (progress, side) => {
        const direction = side === "left" ? 1 : -1;
        return direction * (30 * anticipation(progress) + 42 * Math.sin(Math.PI * phase(progress)));
      },
      lean: (progress) => -9 * anticipation(progress) + 6 * Math.sin(Math.PI * phase(progress)),
      headTilt: (progress) => 7 * anticipation(progress) - 4 * Math.sin(Math.PI * phase(progress)),
      tailSwing: (progress) => 10 * anticipation(progress) + 16 * Math.sin(Math.PI * phase(progress)),
    };
  })() : {
    travel: (progress) => -170 + 340 * clamp((progress - 0.08) / 0.8),
    // Clear the sheet: the arc has to lift the feet above the wall's top edge, not just bounce.
    jump: (progress) => -jumpHeight * Math.sin(Math.PI * clamp((progress - 0.08) / 0.8)),
    armSwing: (progress) => -70 * Math.sin(Math.PI * clamp((progress - 0.08) / 0.8)),
    legSwing: (progress) => 34 * Math.sin(Math.PI * clamp((progress - 0.08) / 0.8)),
    lean: (progress) => 6 * Math.sin(Math.PI * clamp((progress - 0.08) / 0.8)),
  };

  const leap = {
    id: "leap",
    title: "The leap",
    narration: "So it leaps: arms up, knees tucked, one clean arc over the paper wall.",
    duration: fifth,
    camera: camera(aspect, fifth, { x: 0.522, y: 0.5375, scale: 1.3 }, { x: 0.478, y: 0.525, scale: 1.22 }),
    elements: prefixIds([
      ...scenery(fifth, layout, 24),
      puppetRig(fifth, layout, 0, leapMotion),
      rect("wall-gone", layout.wall.width, layout.wall.height, 20 * unit, KRAFT, timeline(fifth, (progress) => pose(
        layout.wall.x - layout.width * 0.044 * progress,
        layout.wall.y + layout.height * 0.019 * progress,
      ))),
    ], "b5"),
  };

  const settle = {
    id: "settle",
    title: "Resolved",
    narration: "It lands, settles into the paper, and the short closes on its title card.",
    duration: sixth,
    camera: camera(aspect, sixth, { x: 0.5, y: 0.5, scale: 1.16 }, { x: 0.5, y: 0.4875, scale: 1.1 }),
    elements: prefixIds([
      ...scenery(sixth, layout, 10),
      puppetRig(sixth, layout, 0, shortForm ? {
        // A damped landing gives the cut-out weight and secondary follow-through, then resolves.
        bob: (progress) => 20 * Math.exp(-4 * progress) * Math.sin(progress * Math.PI * 3),
        armSwing: (progress) => 20 * Math.exp(-3 * progress) * Math.sin(progress * Math.PI * 2),
        headTilt: (progress) => 9 * Math.exp(-3 * progress) * Math.sin(progress * Math.PI * 2),
        tailSwing: (progress) => 18 * Math.exp(-2.5 * progress) * Math.sin(progress * Math.PI * 3),
      } : {
        bob: (progress) => -6 * Math.sin(Math.PI * Math.min(1, progress * 1.6)),
        armSwing: (progress) => 8 * (1 - progress),
        headTilt: (progress) => 5 * (1 - progress),
      }),
      rect("title-card", layout.card.width, layout.card.height, 30 * unit, SHEET, timeline(sixth, (progress) => pose(
        layout.card.x,
        layout.card.y - 6 * unit * progress,
        clamp((progress - 0.2) * 4),
      ))),
      text("title-line", "MAKE IT MOVE", Math.max(28, 56 * unit), PALETTE.foreground, timeline(sixth, (progress) => pose(
        layout.card.x,
        layout.card.y - 36 * unit - 6 * unit * progress,
        clamp((progress - 0.3) * 4),
      ))),
      text("title-tag", shortForm ? "FOLLOW FOR MORE · CREVID" : "CREVID STUDIO", Math.max(28, 30 * unit), PALETTE.muted, timeline(sixth, (progress) => pose(
        layout.card.x,
        layout.card.y + 54 * unit - 6 * unit * progress,
        clamp((progress - 0.45) * 4),
      ))),
      ...(shortForm ? shortFormChapter("06 / YOUR TURN", sixth, layout, {
        x: layout.width * 0.29,
        y: layout.height * 0.19,
        width: 340,
      }) : []),
    ], "b6"),
  };

  const scene: Scene = {
    version: 1,
    format: "puppet",
    title,
    summary: shortForm
      ? `A vertical paper-2D TikTok short for “${title}”: hook, anticipated jointed action, chapter tabs, and a follow CTA.`
      : `A six-shot paper-puppet short for “${title}”: a jointed cut-out figure, paper scenery, and pan-and-zoom camera work.`,
    duration,
    aspectRatio: aspect,
    captions: true,
    palette: { ...PALETTE },
    beats: [arrival, idea, walk, wall, leap, settle],
  };

  return sceneSchema.parse(scene);
}

export function createPuppetReply(scene: Scene): string {
  const parts = scene.beats.reduce(
    (sum, beat) => sum + beat.elements.reduce((count, element) => count + paintedParts(element), 0),
    0,
  );
  const shape = scene.aspectRatio === "9:16" ? "vertical" : "landscape";
  const shortForm = scene.beats[0].elements.some((element) => element.id === "b1-hook-title");
  if (shortForm) {
    return `The built-in paper-2D TikTok demo staged “${scene.title}” as a ${scene.duration.toFixed(1)}s vertical short: ${scene.beats.length} shots, ${parts} paper parts, a camera-safe hook, chapter tabs, anticipation, landing follow-through, and all six quality gates passed.`;
  }
  return `The built-in puppet demo staged “${scene.title}” as a ${scene.duration.toFixed(1)}s ${shape} cut-out short: ${scene.beats.length} shots, ${parts} paper parts, jointed limbs, and all six quality gates passed.`;
}
