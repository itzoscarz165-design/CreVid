import { clamp, estimateTextWidth } from "./motion.ts";
import { createPaperReply, createPaperScene } from "./paper.ts";
import { createPuppetReply, createPuppetScene } from "./puppet.ts";
import { isPaperRequest, isPuppetRequest, promptSource, requestedDurationSeconds, titleFromPrompt, wantsLandscape } from "./prompt.ts";
import { sceneSchema } from "./scene.ts";
import type { Element, Keyframe, Scene } from "./scene.ts";
import type { Transform } from "./motion.ts";

type TextElement = Extract<Element, { type: "text" }>;
type RectElement = Extract<Element, { type: "rect" }>;
type CircleElement = Extract<Element, { type: "circle" }>;
type PathElement = Extract<Element, { type: "path" }>;

const pose = (x: number, y: number, opacity = 1, scale = 1, rotation = 0): Transform => ({
  x,
  y,
  opacity,
  scale,
  rotation,
});

function frames(duration: number, from: Transform, to: Transform, delay = 0, drift = 0): Keyframe[] {
  const entranceEnd = Math.min(duration - 0.5, delay + 0.72);
  const times = Array.from(
    new Set([0, delay, entranceEnd, duration * 0.46, duration * 0.76, duration].map((time) => Number(time.toFixed(3)))),
  )
    .filter((time) => time >= 0 && time <= duration)
    .sort((a, b) => a - b);

  return times.map((time, index) => {
    let current = from;
    let ease: Keyframe["ease"] = "ease-out";
    if (time >= entranceEnd && time < duration * 0.46) {
      current = { ...to, y: to.y + drift * 0.15 };
    } else if (time >= duration * 0.46 && time < duration * 0.76) {
      current = { ...to, y: to.y + drift * 0.65 };
      ease = "ease-in-out";
    } else if (time >= duration * 0.76 && time < duration) {
      current = { ...to, y: to.y + drift };
      ease = "ease-in-out";
    } else if (time === duration) {
      current = { ...to, y: to.y + drift * 0.55 };
      ease = "ease-in-out";
    }
    return { at: time, ...current, ease: index === 0 ? "linear" : ease };
  });
}

function text(
  id: string,
  value: string,
  fontSize: number,
  fill: string,
  keyframes: Keyframe[],
  fontWeight = 600,
  anchor: TextElement["anchor"] = "middle",
): TextElement {
  return { id, type: "text", text: value, fontSize, fontWeight, anchor, fill, keyframes };
}

function rect(
  id: string,
  width: number,
  height: number,
  radius: number,
  fill: string,
  keyframes: Keyframe[],
  stroke?: string,
): RectElement {
  return { id, type: "rect", width, height, radius, fill, stroke, strokeWidth: stroke ? 2 : undefined, keyframes };
}

function circle(id: string, radius: number, fill: string, keyframes: Keyframe[]): CircleElement {
  return { id, type: "circle", radius, fill, keyframes };
}

function path(id: string, d: string, stroke: string, strokeWidth: number, keyframes: Keyframe[]): PathElement {
  return { id, type: "path", d, fill: "none", stroke, strokeWidth, keyframes };
}

function sceneLabels(prompt: string): [string, string, string] {
  if (/launch|product|app|saas/i.test(prompt)) return ["LAUNCH", "ADOPT", "GROW"];
  if (/learn|explain|how|lesson|idea/i.test(prompt)) return ["QUESTION", "CLARITY", "ANSWER"];
  if (/story|film|cinematic|curiosity/i.test(prompt)) return ["BEGIN", "CONFLICT", "RESOLVE"];
  return ["IGNITE", "MOVE", "RESOLVE"];
}

export function createDemoScene(prompt: string): Scene {
  // Direction is authoring guidance for live AI, not a second set of demo classification keywords.
  const source = promptSource(prompt);
  // Jointed-character prompts get the puppet format before the flat paper-cut check.
  if (isPuppetRequest(source)) return createPuppetScene(source, wantsLandscape(source) ? "16:9" : "9:16");
  // Vertical paper-cut prompts get their own stage and layout instead of the landscape template.
  if (isPaperRequest(source)) return createPaperScene(source);

  const title = titleFromPrompt(source);
  const requested = requestedDurationSeconds(source);
  const duration = requested === null ? 11.4 : clamp(requested, 9, 15);
  const firstDuration = Number((duration * 0.32).toFixed(2));
  const secondDuration = Number((duration * 0.36).toFixed(2));
  const finalDuration = Number((duration - firstDuration - secondDuration).toFixed(2));
  const labels = sceneLabels(source);
  const foreground = "#F5F3EF";
  const accent = "#FF624D";
  const muted = "#A2A2AC";
  const titleWidthAtMaximum = estimateTextWidth(title, 72, 650);
  const titleSize = Math.max(28, Math.min(72, (72 * 1180) / titleWidthAtMaximum));

  const scene: Scene = {
    version: 1,
    title,
    summary: `A three-beat motion study for “${title}”, with staggered entrances, clear visual hierarchy, and a resolved final frame.`,
    duration: Number(duration.toFixed(2)),
    aspectRatio: "16:9",
    captions: true,
    palette: { background: "#111113", foreground, accent, muted },
    beats: [
      {
        id: "opening",
        title: "Opening statement",
        narration: `${title}. A clear idea enters the frame with purpose and room to breathe.`,
        duration: firstDuration,
        elements: [
          circle("opening-halo", 250, "#1C1215", frames(firstDuration, pose(800, 420, 0, 0.65), pose(800, 420, 0.9, 1), 0, -8)),
          text("opening-kicker", "CREVID / MOTION STUDY", 28, accent, frames(firstDuration, pose(800, 274, 0), pose(800, 240), 0.05, -5), 700),
          text("opening-title", title, titleSize, foreground, frames(firstDuration, pose(800, 448, 0, 0.96), pose(800, 405), 0.12, -7), 650),
          rect("opening-rule", 220, 6, 3, accent, frames(firstDuration, pose(800, 530, 0, 0.05), pose(800, 525), 0.28, 0)),
          circle("opening-dot", 12, accent, frames(firstDuration, pose(1500, 405, 0, 0.4), pose(1500, 405), 0.32, 8)),
          rect("opening-tile", 46, 46, 12, "#29292F", frames(firstDuration, pose(100, 405, 0, 0.6, -35), pose(100, 405, 1, 1, 0), 0.22, -10)),
        ],
      },
      {
        id: "development",
        title: "Build the idea",
        narration: `${labels[0]}, ${labels[1]}, ${labels[2]}. Three connected moves give the idea structure and rhythm.`,
        duration: secondDuration,
        elements: [
          text("development-heading", "ONE IDEA. THREE MOVES.", 30, muted, frames(secondDuration, pose(800, 224, 0), pose(800, 190), 0, -4), 700),
          ...[400, 800, 1200].flatMap((x, index): Element[] => [
            rect(
              `development-card-${index + 1}`,
              300,
              210,
              24,
              "#19191E",
              frames(secondDuration, pose(x, 504, 0, 0.94), pose(x, 450), index * 0.18, -7),
              "#34343C",
            ),
            text(
              `development-label-${index + 1}`,
              `0${index + 1}  ${labels[index]}`,
              34,
              index === 1 ? accent : foreground,
              frames(secondDuration, pose(x, 482, 0), pose(x, 450), 0.12 + index * 0.18, -7),
              650,
            ),
          ]),
        ],
      },
      {
        id: "resolution",
        title: "Resolved final frame",
        narration: "Every movement resolves into one memorable final frame. Make it move with CreVid.",
        duration: finalDuration,
        elements: [
          circle("resolution-halo", 230, "#1C1215", frames(finalDuration, pose(800, 420, 0, 0.7), pose(800, 420, 1, 1), 0, -6)),
          circle("resolution-disc", 150, "#281518", frames(finalDuration, pose(800, 420, 0, 0.5), pose(800, 420, 1, 1), 0.08, 5)),
          path("resolution-check", "M-130 0 L-35 95 L150 -105", accent, 26, frames(finalDuration, pose(800, 420, 0, 0.72, -8), pose(800, 420, 1, 1, 0), 0.18, -5)),
          text("resolution-title", "MAKE IT MOVE.", 56, foreground, frames(finalDuration, pose(800, 744, 0), pose(800, 710), 0.3, -5), 700),
          text("resolution-kicker", "CREVID STUDIO", 28, muted, frames(finalDuration, pose(800, 820, 0), pose(800, 790), 0.4, -4), 700),
        ],
      },
    ],
  };

  return sceneSchema.parse(scene);
}

export function createDemoReply(scene: Scene): string {
  if (scene.format === "puppet") return createPuppetReply(scene);
  if (scene.aspectRatio === "9:16") return createPaperReply(scene);
  return `“${scene.title}” is storyboarded as ${scene.beats.length} connected beats. The preview is ready, and all six quality gates passed.`;
}

export { titleFromPrompt } from "./prompt.ts";
