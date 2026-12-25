export const PLATFORM_PRESETS = [
  { id: "youtube", label: "YouTube", aspectRatio: "16:9", resolution: 1080, fps: 30, bitrateMbps: 10, format: "mp4" },
  { id: "tiktok", label: "TikTok", aspectRatio: "9:16", resolution: 1080, fps: 30, bitrateMbps: 8, format: "mp4" },
  { id: "reels", label: "Instagram Reels", aspectRatio: "9:16", resolution: 1080, fps: 30, bitrateMbps: 8, format: "mp4" },
  { id: "shorts", label: "YouTube Shorts", aspectRatio: "9:16", resolution: 1080, fps: 60, bitrateMbps: 12, format: "mp4" },
  { id: "linkedin", label: "LinkedIn", aspectRatio: "16:9", resolution: 1080, fps: 30, bitrateMbps: 8, format: "mp4" },
] as const;

export type PlatformPresetId = (typeof PLATFORM_PRESETS)[number]["id"] | "custom";
export type ExportContainer = "mp4" | "webm";

export function defaultBitrateMbps(format: ExportContainer, resolution: 720 | 1080, fps: 30 | 60): number {
  if (format === "webm") return resolution === 1080 ? 10 : 6;
  if (resolution === 1080) return fps === 60 ? 14 : 10;
  return fps === 60 ? 8 : 6;
}

/** Container overhead and optional 64 kbps narration are included; codec output still varies. */
export function estimateExportMB(durationSeconds: number, bitrateMbps: number, narration = false): number {
  const audioMbps = narration ? 0.064 : 0;
  return Math.max(0, durationSeconds) * (Math.max(0, bitrateMbps) + audioMbps) / 8 * 1.03;
}

export function presetById(id: PlatformPresetId) {
  return PLATFORM_PRESETS.find((preset) => preset.id === id) ?? null;
}
