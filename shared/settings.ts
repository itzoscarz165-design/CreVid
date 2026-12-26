import { z } from "zod";

export const SAFE_AREA_OVERLAYS = ["none", "title", "captions", "tiktok", "reels", "shorts", "youtube"] as const;
export const PLAYBACK_SPEEDS = [0.75, 1, 1.5] as const;

export const settingsSchema = z.object({
  version: z.literal(1).default(1),
  promptHighlight: z.boolean().default(true),
  promptDiffLayout: z.enum(["split", "stacked"]).default("split"),
  variantPreview: z.number().min(0.25).max(0.75).default(0.52),
  brandLogoAutoEnable: z.boolean().default(true),
  autoplay: z.boolean().default(true),
  loop: z.boolean().default(false),
  playbackSpeed: z.number().refine((value) => PLAYBACK_SPEEDS.includes(value as (typeof PLAYBACK_SPEEDS)[number]), "Unsupported playback speed").default(1),
  captions: z.boolean().default(true),
  reducedMotion: z.boolean().default(false),
  safeAreaOverlay: z.enum(SAFE_AREA_OVERLAYS).default("none"),
  exportFormat: z.enum(["auto", "mp4", "webm"]).default("auto"),
  exportResolution: z.union([z.literal(720), z.literal(1080)]).default(720),
  exportFps: z.union([z.literal(30), z.literal(60)]).default(30),
  exportBitrateMode: z.enum(["recommended", "custom"]).default("recommended"),
  exportBitrateMbps: z.number().min(0.5).max(30).default(6),
  exportCaptions: z.boolean().default(true),
  exportBatchBoth: z.boolean().default(false),
}).strict();

export type Settings = z.infer<typeof settingsSchema>;
export type SafeAreaOverlay = (typeof SAFE_AREA_OVERLAYS)[number];
export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});
