/**
 * Stage geometry shared by the schema, the quality reviewer, the player, and the video exporter.
 * A scene is authored in its own stage coordinate system, so the same element data can be rendered
 * landscape (1600×900) or vertical (900×1600) without changing frame-by-frame output.
 */
export const ASPECT_RATIOS = ["16:9", "9:16"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export interface StageSize {
  width: number;
  height: number;
}

export interface SafeFrame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const STAGES: Record<AspectRatio, StageSize> = {
  "16:9": { width: 1600, height: 900 },
  "9:16": { width: 900, height: 1600 },
};

/** Title-safe margin in stage units, matching the original landscape frame. */
const MARGIN_X = 56;
const MARGIN_Y = 48;

export function stageDimensions(aspectRatio: AspectRatio): StageSize {
  return STAGES[aspectRatio];
}

export function safeFrame(aspectRatio: AspectRatio): SafeFrame {
  const { width, height } = stageDimensions(aspectRatio);
  return { left: MARGIN_X, right: width - MARGIN_X, top: MARGIN_Y, bottom: height - MARGIN_Y };
}

export type ExportResolution = 720 | 1080;

/** Portrait exports keep the same short side as their landscape namesakes (720p/1080p). */
export function exportDimensions(resolution: ExportResolution, aspectRatio: AspectRatio = "16:9"): StageSize {
  if (aspectRatio === "9:16") {
    return resolution === 1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  return resolution === 1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

/**
 * Landscape spots stay inside the original 8–18 second contract. Vertical short-form scenes may run
 * up to 30 seconds, which is the length paper-cut shorts need without becoming a long-form format.
 */
export function durationRange(aspectRatio: AspectRatio): { min: number; max: number } {
  return { min: 8, max: aspectRatio === "9:16" ? 30 : 18 };
}
