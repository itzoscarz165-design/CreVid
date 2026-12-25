import { z } from "zod";
import { SCENE_FORMATS } from "./format.ts";
import { ASPECT_RATIOS } from "./stage.ts";

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex colour");

export const easeSchema = z.enum(["linear", "ease-out", "ease-in-out", "spring"]);

export const fontFamilySchema = z.enum(["sans", "serif", "mono"]);

/** Embedded raster logos are size-bounded and exclude SVG/scripts and remote URLs. */
export const logoDataSchema = z
  .string()
  .max(140_000, "Logo data is too large; choose a simpler image")
  .regex(/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/, "Use an embedded PNG, JPEG, or WebP logo");

export const brandLogoSchema = z
  .object({
    src: logoDataSchema,
    /** Width as a fraction of stage width; layout is recomputed for each aspect ratio. */
    widthFraction: z.number().min(0.05).max(0.18),
    aspectRatio: z.number().min(0.1).max(10),
  })
  .strict();

export const captionStyleSchema = z
  .object({
    fontFamily: fontFamilySchema,
    fontScale: z.number().min(0.9).max(1.3),
    position: z.enum(["top", "bottom"]),
    background: z.boolean(),
    color: z.enum(["light", "dark"]),
    highlight: z.boolean(),
  })
  .strict();

export const keyframeSchema = z
  .object({
    at: z.number().min(0).max(12),
    /** Joint-local coordinates may sit left of/above their parent, so the schema allows negatives. */
    x: z.number().min(-600).max(2000),
    y: z.number().min(-600).max(2000),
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

const textElementSchema = z
  .object({
    ...elementBase,
    type: z.literal("text"),
    text: z.string().min(1).max(64),
    fontSize: z.number().min(24).max(96),
    fontWeight: z.number().min(400).max(800),
    anchor: z.enum(["start", "middle", "end"]),
    fill: hexColorSchema,
    /** Optional brand typography; older scenes retain the original sans-serif face. */
    fontFamily: fontFamilySchema.optional(),
  })
  .strict();

const rectElementSchema = z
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
  .strict();

const circleElementSchema = z
  .object({
    ...elementBase,
    type: z.literal("circle"),
    radius: z.number().min(2).max(400),
    fill: hexColorSchema,
    stroke: hexColorSchema.optional(),
    strokeWidth: z.number().min(0).max(40).optional(),
  })
  .strict();

const pathElementSchema = z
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
  .strict();

/** A sprite must be a local, same-origin image; no remote URLs and no directory traversal. */
export const spriteSrcSchema = z
  .string()
  .regex(/^\/assets\/[a-zA-Z0-9][\w.-]*\.(?:png|jpe?g|webp|svg)$/, "Sprites must reference a local /assets image");

const spriteElementSchema = z
  .object({
    ...elementBase,
    type: z.literal("sprite"),
    src: spriteSrcSchema,
    width: z.number().min(1).max(1600),
    height: z.number().min(1).max(1600),
  })
  .strict();

const groupElementSchema = z
  .object({
    ...elementBase,
    type: z.literal("group"),
    children: z.array(z.lazy(() => elementSchema)).min(1).max(16),
  })
  .strict();

export type LeafElement =
  | z.infer<typeof textElementSchema>
  | z.infer<typeof rectElementSchema>
  | z.infer<typeof circleElementSchema>
  | z.infer<typeof pathElementSchema>;
export type SpriteElement = z.infer<typeof spriteElementSchema>;
export interface GroupElement {
  id: string;
  type: "group";
  keyframes: Keyframe[];
  children: Element[];
}
export type Element = LeafElement | SpriteElement | GroupElement;

export const leafElementSchema = z.discriminatedUnion("type", [
  textElementSchema,
  rectElementSchema,
  circleElementSchema,
  pathElementSchema,
]);

export const elementSchema = z.lazy(() =>
  z.discriminatedUnion("type", [
    textElementSchema,
    rectElementSchema,
    circleElementSchema,
    pathElementSchema,
    spriteElementSchema,
    groupElementSchema,
  ]),
) as unknown as z.ZodType<Element>;

export const beatSchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z][\w-]{0,39}$/),
    title: z.string().min(3).max(48),
    narration: z.string().min(3).max(180),
    duration: z.number().min(2.4).max(12),
    elements: z.array(elementSchema).min(2).max(40),
    /** Optional pan/zoom. x/y are the viewport centre; scale is the zoom (never below 1). */
    camera: keyframesSchema.optional(),
  })
  .strict();

export const sceneSchema = z
  .object({
    version: z.literal(1),
    /** Defaults to "spot" so scenes saved before formats existed keep their contract. */
    format: z.enum(SCENE_FORMATS).optional(),
    title: z.string().min(3).max(64),
    summary: z.string().min(10).max(180),
    /** Schema ceiling; the quality reviewer enforces the per-format runtime. */
    duration: z.number().min(6).max(90),
    aspectRatio: z.enum(ASPECT_RATIOS),
    captions: z.literal(true),
    captionStyle: captionStyleSchema.optional(),
    brandLogo: brandLogoSchema.optional(),
    palette: z
      .object({
        background: hexColorSchema,
        foreground: hexColorSchema,
        accent: hexColorSchema,
        muted: hexColorSchema,
      })
      .strict(),
    beats: z.array(beatSchema).min(2).max(12),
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
    const register = (id: string) => {
      if (ids.has(id)) context.addIssue({ code: "custom", message: `Duplicate id: ${id}` });
      ids.add(id);
    };
    const registerElement = (element: Element) => {
      register(element.id);
      if (element.type === "group") element.children.forEach(registerElement);
    };
    for (const beat of scene.beats) {
      register(beat.id);
      beat.elements.forEach(registerElement);
    }
  });

export type Ease = z.infer<typeof easeSchema>;
export type Keyframe = z.infer<typeof keyframeSchema>;
export type Beat = z.infer<typeof beatSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type Palette = Scene["palette"];
export type CaptionStyle = z.infer<typeof captionStyleSchema>;
export type FontFamily = z.infer<typeof fontFamilySchema>;

export interface QualityIssue {
  id: string;
  message: string;
  beatId?: string;
  elementId?: string;
  /** Local time within beatId, in seconds. */
  time: number;
  suggestion: string;
}

export interface QualityCheck {
  id: "timeline" | "composition" | "motion" | "legibility" | "captions" | "performance";
  label: string;
  status: "pass" | "fail";
  detail: string;
  issues?: QualityIssue[];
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
