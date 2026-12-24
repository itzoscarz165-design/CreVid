import { clamp, estimateTextWidth } from "./motion.ts";
import { requestedDurationSeconds, titleFromPrompt } from "./prompt.ts";
import { sceneSchema } from "./scene.ts";
import type { Element, Keyframe, Scene } from "./scene.ts";
import type { Transform } from "./motion.ts";

type TextElement = Extract<Element, { type: "text" }>;
type RectElement = Extract<Element, { type: "rect" }>;
type CircleElement = Extract<Element, { type: "circle" }>;

/**
 * Paper-cut shorts: flat sheets of colour that slide over each other with an offset shadow,
 * hand-cut rotation, and warm stock instead of the dark studio palette. Everything stays inside
 * the deterministic scene contract so the same gates, player, and exporter apply.
 */
const PALETTE = {
  background: "#F4EAD8",
  foreground: "#241D16",
  accent: "#A83E26",
  muted: "#6E5D48",
};

const SHEET = "#FFFDF7";
const KRAFT = "#EFE0C4";
const KRAFT_LIGHT = "#F7EFDF";
const SHADOW = "#E2D2B4";

const MIN_DURATION = 16;
const MAX_DURATION = 30;
const DEFAULT_DURATION = 24;
const MAX_FRAMES = 7;
const MAX_FRAME_GAP = 1.7;

const pose = (x: number, y: number, opacity = 1, scale = 1, rotation = 0): Transform => ({
  x,
  y,
  opacity,
  scale,
  rotation,
});

/**
 * Keyframe times for a paper beat. Cut-paper movement reads as a series of small slides, so frames
 * are spread evenly enough to avoid a dead hold, and capped so the beat stays inside its budget.
 */
function paperFrames(duration: number, from: Transform, to: Transform, delay = 0, drift = 0, wobble = 0): Keyframe[] {
  const enterEnd = Math.min(duration - 0.3, delay + 0.6);
  const times = [0, delay, enterEnd];
  let cursor = enterEnd;
  while (cursor < duration - 0.15) {
    cursor = Math.min(duration, cursor + MAX_FRAME_GAP);
    times.push(cursor);
  }
  let unique = [...new Set(times.map((time) => Number(time.toFixed(3))))]
    .filter((time) => time >= 0 && time <= duration)
    .sort((a, b) => a - b);

  if (unique.length > MAX_FRAMES) {
    const tail = MAX_FRAMES - 3;
    const span = duration - enterEnd;
    unique = [...new Set([0, delay, enterEnd, ...Array.from({ length: tail }, (_, index) => enterEnd + (span * (index + 1)) / tail)]
      .map((time) => Number(time.toFixed(3))))]
      .filter((time) => time >= 0 && time <= duration)
      .sort((a, b) => a - b);
  }

  return unique.map((time) => {
    if (time <= delay) return { at: time, ...from, ease: "linear" as const };
    if (time < enterEnd) return { at: time, ...from, ease: "ease-out" as const };
    const progress = clamp((time - enterEnd) / Math.max(0.001, duration - enterEnd));
    const settled: Transform = {
      x: to.x,
      y: to.y + drift * progress,
      opacity: to.opacity,
      scale: to.scale,
      rotation: to.rotation + Math.sin(progress * Math.PI) * wobble,
    };
    return { at: time, ...settled, ease: time === enterEnd ? ("ease-out" as const) : ("ease-in-out" as const) };
  });
}

function text(
  id: string,
  value: string,
  fontSize: number,
  fill: string,
  keyframes: Keyframe[],
  fontWeight = 650,
): TextElement {
  return { id, type: "text", text: value, fontSize, fontWeight, anchor: "middle", fill, keyframes };
}

function sheet(
  id: string,
  width: number,
  height: number,
  radius: number,
  fill: string,
  keyframes: Keyframe[],
): RectElement {
  return { id, type: "rect", width, height, radius, fill, keyframes };
}

function dot(id: string, radius: number, fill: string, keyframes: Keyframe[]): CircleElement {
  return { id, type: "circle", radius, fill, keyframes };
}

/** Split a long subject into at most two hand-set lines so the type can stay large. */
function titleLines(title: string): string[] {
  if (title.length <= 22) return [title];
  const words = title.split(" ");
  const lines: string[] = [""];
  for (const word of words) {
    const current = lines[lines.length - 1];
    if (!current) lines[lines.length - 1] = word;
    else if (`${current} ${word}`.length <= 24) lines[lines.length - 1] = `${current} ${word}`;
    else lines.push(word);
  }
  const kept = lines.slice(0, 2);
  if (lines.length > 2) kept[1] = `${kept[1]} ${lines.slice(2).join(" ")}`.trim();
  return kept.map((line) => (line.length > 24 ? `${line.slice(0, 23).trim()}…` : line));
}

/** Font size that keeps a line inside its sheet at 28px or larger. */
function fitTextSize(value: string, maxWidth: number, max: number, weight = 650): number {
  const widthAt100 = estimateTextWidth(value, 100, weight);
  return Math.round(clamp((100 * maxWidth) / Math.max(1, widthAt100), 28, max));
}

function wordCount(value: string): number {
  return value.split(/\s+/).filter(Boolean).length;
}

function beatDurations(duration: number): [number, number, number, number] {
  const weights = [0.26, 0.28, 0.24, 0.22];
  let parts = weights.map((weight) => Number((duration * weight).toFixed(2)));
  // The longest paper beat must stay under the schema's 8s beat and keyframe ceiling.
  if (Math.max(...parts) > 7.8) parts = weights.map(() => Number((duration / 4).toFixed(2)));
  const [first, second, third] = parts;
  return [first, second, third, Number((duration - first - second - third).toFixed(2))];
}

function coverBeat(title: string, lines: string[], duration: number): Scene["beats"][number] {
  const size = fitTextSize(lines[0], 520, 72);
  const secondSize = lines[1] ? fitTextSize(lines[1], 520, 72) : 0;
  const titleY = lines.length > 1 ? 690 : 720;
  const subY = titleY + (lines.length > 1 ? 190 : 110);

  const elements: Element[] = [
    sheet("cover-shadow", 700, 1260, 30, SHADOW, paperFrames(duration, pose(450, 790, 0, 0.98, -1), pose(466, 790, 0.55, 1, -1), 0.1, -12)),
    sheet("cover-sheet", 700, 1260, 30, SHEET, paperFrames(duration, pose(450, 790, 0, 0.96, -1), pose(450, 790, 1, 1, -1), 0, -14)),
    sheet("cover-tape", 180, 26, 4, PALETTE.accent,
      paperFrames(duration, pose(450, 140, 0, 0.9, -3), pose(450, 152, 1, 1, -3), 0.3, -4, 0.4)),
    text("cover-kicker", "PAPER / MOTION STUDY", 30, PALETTE.accent,
      paperFrames(duration, pose(450, 340, 0), pose(450, 320, 1), 0.25, -10), 700),
    text("cover-title-1", lines[0], size, PALETTE.foreground,
      paperFrames(duration, pose(430, titleY, 0, 0.98), pose(450, titleY, 1), 0.18, -14)),
  ];
  if (lines[1]) {
    elements.push(text("cover-title-2", lines[1], secondSize, PALETTE.foreground,
      paperFrames(duration, pose(470, titleY + 92, 0, 0.98), pose(450, titleY + 92, 1), 0.32, -14)));
  }
  elements.push(
    text("cover-sub", "CUT PAPER, THEN MOVE", 30, PALETTE.muted,
      paperFrames(duration, pose(450, subY + 20, 0), pose(450, subY, 1), 0.42, -8), 700),
    text("cover-tag", "CREVID STUDIO", 28, PALETTE.muted,
      paperFrames(duration, pose(450, 1260, 0), pose(450, 1240, 1), 0.55, -8), 700),
  );

  return {
    id: "cover",
    title: "Paper cover",
    narration: `${title}. A paper cover sets the frame before the pieces start to slide.`,
    duration,
    elements,
  };
}

function stepsBeat(duration: number): Scene["beats"][number] {
  const rows = [
    { y: 520, fill: SHEET, label: "01  CUT THE SHAPE" },
    { y: 830, fill: KRAFT_LIGHT, label: "02  LAYER THE PIECES" },
    { y: 1140, fill: SHEET, label: "03  MAKE IT MOVE" },
  ] as const;

  const elements: Element[] = [
    sheet("steps-shadow", 640, 940, 28, SHADOW, paperFrames(duration, pose(450, 852, 0, 0.97, 0.6), pose(464, 852, 0.6, 1, 0.6), 0.05, -10)),
    ...rows.flatMap((row, index): Element[] => [
      sheet(`steps-card-${index + 1}`, 560, 230, 22, row.fill,
        paperFrames(duration, pose(450 + (index === 1 ? 26 : -26), row.y, 0, 0.97, index === 1 ? -1 : 1.2), pose(450, row.y, 1, 1, index === 1 ? -1 : 1.2), 0.12 + index * 0.18, -10, 0.5)),
      text(`steps-label-${index + 1}`, row.label, 34, PALETTE.foreground,
        paperFrames(duration, pose(450 + (index === 1 ? 26 : -26), row.y, 0), pose(450, row.y, 1), 0.2 + index * 0.18, -10)),
    ]),
    text("steps-heading", "THREE PAPER MOVES", 30, PALETTE.muted,
      paperFrames(duration, pose(450, 286, 0), pose(450, 270, 1), 0.1, -8), 700),
  ];

  return {
    id: "steps",
    title: "Layered steps",
    narration: "Cut the shape, layer the pieces, then slide them until the idea moves on its own.",
    duration,
    elements,
  };
}

function quoteBeat(duration: number): Scene["beats"][number] {
  return {
    id: "quote",
    title: "Paper quote",
    narration: "Every cut is a decision. Layering still pieces turns one sheet into a moving scene.",
    duration,
    elements: [
      sheet("quote-scrap", 180, 140, 8, KRAFT_LIGHT,
        paperFrames(duration, pose(196, 470, 0, 0.8, -8), pose(190, 460, 1, 1, -8), 0.1, -6, 0.6)),
      sheet("quote-sheet", 720, 560, 28, KRAFT,
        paperFrames(duration, pose(450, 760, 0, 0.97, -1.2), pose(450, 760, 1, 1, -1.2), 0, -10)),
      text("quote-mark", "“", 96, PALETTE.accent,
        paperFrames(duration, pose(430, 650, 0, 0.9), pose(450, 640, 1), 0.2, -8)),
      text("quote-line", "EVERY CUT IS A DECISION", 40, PALETTE.foreground,
        paperFrames(duration, pose(470, 810, 0, 0.98), pose(450, 800, 1), 0.28, -10)),
      text("quote-sub", "THEN IT MOVES", 30, PALETTE.muted,
        paperFrames(duration, pose(450, 900, 0), pose(450, 890, 1), 0.42, -8), 700),
      dot("quote-dot", 16, PALETTE.accent,
        paperFrames(duration, pose(700, 1000, 0, 0.4), pose(700, 960, 1), 0.3, -6)),
      sheet("quote-strip", 260, 8, 4, PALETTE.accent,
        paperFrames(duration, pose(450, 1030, 0, 0.2), pose(450, 1010, 1), 0.5, -6)),
    ],
  };
}

function outroBeat(duration: number): Scene["beats"][number] {
  return {
    id: "outro",
    title: "Resolved card",
    narration: "The last piece settles into a clean card, and the paper short is ready to share.",
    duration,
    elements: [
      sheet("outro-scrap", 220, 60, 6, KRAFT,
        paperFrames(duration, pose(690, 1020, 0, 0.7, -6), pose(700, 1010, 1, 1, -6), 0.16, -6, 0.5)),
      sheet("outro-shadow", 700, 380, 30, SHADOW,
        paperFrames(duration, pose(450, 796, 0, 0.97, 1), pose(466, 804, 0.55, 1, 1), 0.1, -8)),
      sheet("outro-card", 700, 380, 30, SHEET,
        paperFrames(duration, pose(450, 796, 0, 0.96, 1), pose(450, 796, 1, 1, 1), 0.05, -10)),
      dot("outro-dot", 14, PALETTE.accent,
        paperFrames(duration, pose(450, 720, 0, 0.4), pose(450, 700, 1), 0.28, -6)),
      text("outro-title", "MAKE IT MOVE", 56, PALETTE.foreground,
        paperFrames(duration, pose(450, 816, 0, 0.98), pose(450, 800, 1), 0.2, -12)),
      text("outro-kicker", "CREVID STUDIO", 28, PALETTE.muted,
        paperFrames(duration, pose(450, 900, 0), pose(450, 880, 1), 0.38, -8), 700),
    ],
  };
}

export function createPaperScene(prompt: string): Scene {
  const title = titleFromPrompt(prompt);
  const requested = requestedDurationSeconds(prompt);
  const duration = Number(clamp(requested ?? DEFAULT_DURATION, MIN_DURATION, MAX_DURATION).toFixed(2));
  const [first, second, third, fourth] = beatDurations(duration);
  const lines = titleLines(title);

  const scene: Scene = {
    version: 1,
    format: "paper",
    title,
    summary: `A vertical paper-cut short for “${title}”: flat sheets, offset shadows, and hand-cut slide motion across four beats.`,
    duration,
    aspectRatio: "9:16",
    captions: true,
    palette: { ...PALETTE },
    beats: [
      coverBeat(title, lines, first),
      stepsBeat(second),
      quoteBeat(third),
      outroBeat(fourth),
    ],
  };

  return sceneSchema.parse(scene);
}

export function createPaperReply(scene: Scene): string {
  const words = scene.beats.reduce((sum, beat) => sum + wordCount(beat.narration), 0);
  return `The built-in paper-cut demo storyboarded “${scene.title}” as a ${scene.duration.toFixed(1)}s vertical short: four layered beats, ${words} words of narration, and all six quality gates passed.`;
}
