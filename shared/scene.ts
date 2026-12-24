import { z } from "zod";
import { ASPECT_RATIOS } from "./stage.ts";

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex colour");

export const easeSchema = z.enum(["linear", "ease-out", "ease-in-out", "spring"]);

export const keyframeSchema = z
  .object({
    at: z.number().min(0).max(8),
    x: z.number().min(-100).max(1700),
    y: z.number().min(-100).max(1700),
    scale: z.number().min(0.05).max(3),
    opacity: z.number().min(0).max(1),
    rotation: z.number().min(-180).max(180),
    ease: easeSchema,
  })
  .strict();

export const keyframesSchema = z
  .array(keyframeSchema)
  .min(2)
  .max(8)
  .superRefine((frames, context) => {
    if (frames[0].at !== 0) {
      context.addIssue({ code: "custom", message: "The first keyframe must be at 0 seconds" });
    }
    for (let index = 1; index < frames.length; index += 1) {
      if (frames[index].at <= frames[index - 1].at) {
        context.addIssue({ code: "custom", message: "Keyframes must have strictly increasing times" });
        break;
      }
    }
  });

const elementBase = {
  id: z.string().regex(/^[a-zA-Z][\w-]{0,39}$/),
  keyframes: keyframesSchema,
};

export const elementSchema = z.discriminatedUnion("type", [
  z
    .object({
      ...elementBase,
      type: z.literal("text"),
      text: z.string().min(1).max(64),
      fontSize: z.number().min(24).max(96),
      fontWeight: z.number().min(400).max(800),
      anchor: z.enum(["start", "middle", "end"]),
      fill: hexColorSchema,
    })
    .strict(),
  z
    .object({
      ...elementBase,
      type: z.literal("rect"),
      width: z.number().min(1).max(1600),
      height: z.number().min(1).max(1600),
      radius: z.number().min(0).max(80),
      fill: hexColorSchema,
      stroke: hexColorSchema.optional(),
      strokeWidth: z.number().min(0).max(40).optional(),
    })
    .strict(),
  z
    .object({
      ...elementBase,
      type: z.literal("circle"),
      radius: z.number().min(2).max(400),
      fill: hexColorSchema,
      stroke: hexColorSchema.optional(),
      strokeWidth: z.number().min(0).max(40).optional(),
    })
    .strict(),
  z
    .object({
      ...elementBase,
      type: z.literal("path"),
      d: z
        .string()
        .min(3)
        .max(240)
        .regex(/^[MmLlZz0-9 ,.-]+$/, "Use only M, L, Z path commands and numbers"),
      fill: z.union([hexColorSchema, z.literal("none")]),
      stroke: hexColorSchema,
      strokeWidth: z.number().min(1).max(40),
    })
    .strict(),
]);

export const beatSchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z][\w-]{0,39}$/),
    title: z.string().min(3).max(48),
    narration: z.string().min(3).max(180),
    duration: z.number().min(2.4).max(8),
    elements: z.array(elementSchema).min(2).max(10),
  })
  .strict();

export const sceneSchema = z
  .object({
    version: z.literal(1),
    title: z.string().min(3).max(64),
    summary: z.string().min(10).max(180),
    /** Schema ceiling; the quality reviewer enforces the format-specific 8–18s / 8–30s range. */
    duration: z.number().min(6).max(30),
    aspectRatio: z.enum(ASPECT_RATIOS),
    captions: z.literal(true),
    palette: z
      .object({
        background: hexColorSchema,
        foreground: hexColorSchema,
        accent: hexColorSchema,
        muted: hexColorSchema,
      })
      .strict(),
    beats: z.array(beatSchema).min(2).max(6),
  })
  .strict()
  .superRefine((scene, context) => {
    const total = scene.beats.reduce((sum, beat) => sum + beat.duration, 0);
    if (Math.abs(total - scene.duration) > 0.01) {
      context.addIssue({
        code: "custom",
        message: `Scene duration ${scene.duration} must equal the beat total ${total.toFixed(2)}`,
      });
    }

    const ids = new Set<string>();
    for (const beat of scene.beats) {
      for (const id of [beat.id, ...beat.elements.map((element) => element.id)]) {
        if (ids.has(id)) {
          context.addIssue({ code: "custom", message: `Duplicate id: ${id}` });
        }
        ids.add(id);
      }
    }
  });

export type Ease = z.infer<typeof easeSchema>;
export type Keyframe = z.infer<typeof keyframeSchema>;
export type Element = z.infer<typeof elementSchema>;
export type Beat = z.infer<typeof beatSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type Palette = Scene["palette"];

export interface QualityCheck {
  id: "timeline" | "composition" | "motion" | "legibility" | "captions" | "performance";
  label: string;
  status: "pass" | "fail";
  detail: string;
}

export interface QualityReport {
  status: "passed" | "failed";
  score: number;
  checks: QualityCheck[];
  reviewedAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  error?: boolean;
}

export interface ChatResponse {
  reply: string;
  scene: Scene;
  quality: QualityReport;
  mode: "demo" | "live";
}
