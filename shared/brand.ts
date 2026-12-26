import { z } from "zod";
import { captionStyleSchema, fontFamilySchema, hexColorSchema, logoDataSchema, sceneSchema } from "./scene.ts";
import type { Element, Palette, Scene } from "./scene.ts";
import { captionStyleFor } from "./captions.ts";

export const motionPersonalities = ["balanced", "bold", "calm"] as const;
export type MotionPersonality = (typeof motionPersonalities)[number];

const paletteSchema = z.object({
  background: hexColorSchema,
  foreground: hexColorSchema,
  accent: hexColorSchema,
  muted: hexColorSchema,
}).strict();

export const brandKitSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().trim().min(2).max(48),
  palette: paletteSchema,
  fontFamily: fontFamilySchema,
  typographyScale: z.number().min(0.9).max(1.15),
  captionStyle: captionStyleSchema,
  motion: z.enum(motionPersonalities),
  wordmark: z.string().trim().max(48),
  showWordmark: z.boolean(),
  logoSrc: z.union([z.literal(""), logoDataSchema]).default(""),
  logoAspectRatio: z.number().min(0.1).max(10).default(1),
  showLogo: z.boolean().default(false),
  updatedAt: z.string().min(1).max(40),
}).strict().superRefine((kit, context) => {
  if (kit.showLogo && !kit.logoSrc) {
    context.addIssue({ code: "custom", path: ["logoSrc"], message: "Choose a logo image or turn off the logo watermark" });
  }
});

export type BrandKit = z.infer<typeof brandKitSchema>;

export function createBrandKit(scene: Scene, name: string, id: string, updatedAt = new Date().toISOString()): BrandKit {
  return brandKitSchema.parse({
    id,
    name,
    palette: { ...scene.palette },
    fontFamily: "sans",
    typographyScale: 1,
    captionStyle: captionStyleFor(scene),
    motion: "balanced",
    wordmark: scene.title.slice(0, 48),
    showWordmark: false,
    logoSrc: scene.brandLogo?.src ?? "",
    logoAspectRatio: scene.brandLogo?.aspectRatio ?? 1,
    showLogo: Boolean(scene.brandLogo),
    updatedAt,
  });
}

function colorMapper(source: Palette, target: Palette): (color: string) => string {
  const roles = new Map<string, string>();
  for (const role of ["background", "foreground", "accent", "muted"] as const) {
    roles.set(source[role].toLowerCase(), target[role]);
  }
  return (color) => roles.get(color.toLowerCase()) ?? color;
}

export function applyMotionPersonality(scene: Scene, personality: MotionPersonality): Scene {
  if (personality === "balanced") return structuredClone(scene);
  const next = structuredClone(scene);
  const visit = (element: Element): void => {
    element.keyframes = element.keyframes.map((frame, index) => {
      if (index === 0) return frame;
      if (personality === "calm" && (frame.ease === "spring" || frame.ease === "ease-out")) {
        return { ...frame, ease: "ease-in-out" as const };
      }
      if (personality === "bold" && (frame.ease === "linear" || frame.ease === "ease-in-out")) {
        return { ...frame, ease: "ease-out" as const };
      }
      return frame;
    });
    if (element.type === "group") element.children.forEach(visit);
  };
  for (const beat of next.beats) {
    beat.elements.forEach(visit);
    beat.camera = beat.camera?.map((frame, index) => {
      if (index === 0) return frame;
      if (personality === "calm" && (frame.ease === "spring" || frame.ease === "ease-out")) {
        return { ...frame, ease: "ease-in-out" as const };
      }
      if (personality === "bold" && (frame.ease === "linear" || frame.ease === "ease-in-out")) {
        return { ...frame, ease: "ease-out" as const };
      }
      return frame;
    });
  }
  return next;
}

function restyleElement(element: Element, mapColor: (color: string) => string, kit: BrandKit): void {
  if (element.type === "text") {
    element.fill = mapColor(element.fill);
    element.fontSize = Math.min(96, Math.max(28, Math.round(element.fontSize * kit.typographyScale)));
    element.fontFamily = kit.fontFamily;
  } else if (element.type === "rect" || element.type === "circle") {
    element.fill = mapColor(element.fill);
    if (element.stroke) element.stroke = mapColor(element.stroke);
  } else if (element.type === "path") {
    if (element.fill !== "none") element.fill = mapColor(element.fill);
    element.stroke = mapColor(element.stroke);
  }
  if (element.type === "group") element.children.forEach((child) => restyleElement(child, mapColor, kit));
}

function wordmarkSlot(scene: Scene): Extract<Element, { type: "text" }> | null {
  const candidates: Extract<Element, { type: "text" }>[] = [];
  const visit = (element: Element): void => {
    if (element.type === "text" && /(?:kicker|wordmark|brand|logo)$/i.test(element.id)) {
      candidates.push(element);
    }
    if (element.type === "group") element.children.forEach(visit);
  };
  scene.beats.forEach((beat) => beat.elements.forEach(visit));
  return candidates[candidates.length - 1] ?? null;
}

/** Apply a reusable kit without adding external assets or exceeding the scene's element budget. */
export function applyBrandKit(scene: Scene, kit: BrandKit): Scene {
  const parsedKit = brandKitSchema.parse(kit);
  const next = structuredClone(scene);
  const mapColor = colorMapper(scene.palette, parsedKit.palette);
  next.palette = { ...parsedKit.palette };
  next.captionStyle = { ...parsedKit.captionStyle };
  for (const beat of next.beats) {
    beat.elements.forEach((element) => restyleElement(element, mapColor, parsedKit));
  }
  if (parsedKit.showWordmark && parsedKit.wordmark) {
    const slot = wordmarkSlot(next);
    if (slot) slot.text = parsedKit.wordmark.slice(0, 48);
  }
  if (parsedKit.showLogo) {
    next.brandLogo = {
      src: parsedKit.logoSrc,
      widthFraction: 0.1,
      aspectRatio: parsedKit.logoAspectRatio,
    };
  } else {
    delete next.brandLogo;
  }
  return sceneSchema.parse(applyMotionPersonality(next, parsedKit.motion));
}

export function hasWordmarkSlot(scene: Scene): boolean {
  return wordmarkSlot(scene) !== null;
}
