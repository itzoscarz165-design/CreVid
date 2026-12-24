import type { AspectRatio } from "./stage.ts";
import { stageDimensions } from "./stage.ts";

/**
 * Scene formats. A format is a contract: runtime, beat count, element/keyframe budget, and which
 * scene features are allowed. Budgets are per format, so adding a richer format never loosens the
 * gates that the existing formats must pass.
 */
export const SCENE_FORMATS = ["spot", "paper", "puppet"] as const;
export type SceneFormat = (typeof SCENE_FORMATS)[number];

export interface FormatRules {
  minDuration: number;
  maxDuration: number;
  minBeats: number;
  maxBeats: number;
  maxBeatDuration: number;
  /** Rendered leaves per beat (groups count as their children, not as an extra element). */
  maxElements: number;
  /** Total keyframes per beat, including group and child keyframes. */
  maxKeyframes: number;
  maxPaths: number;
  /** Maximum group nesting depth. 0 means groups are not allowed at all. */
  maxDepth: number;
  allowsCamera: boolean;
  allowsSprites: boolean;
}

const RULES: Record<SceneFormat, FormatRules> = {
  spot: {
    minDuration: 8,
    maxDuration: 18,
    minBeats: 2,
    maxBeats: 4,
    maxBeatDuration: 8,
    maxElements: 8,
    maxKeyframes: 56,
    maxPaths: 2,
    maxDepth: 0,
    allowsCamera: false,
    allowsSprites: false,
  },
  paper: {
    minDuration: 16,
    maxDuration: 30,
    minBeats: 3,
    maxBeats: 5,
    maxBeatDuration: 8,
    maxElements: 8,
    maxKeyframes: 56,
    maxPaths: 2,
    maxDepth: 0,
    allowsCamera: false,
    allowsSprites: false,
  },
  puppet: {
    minDuration: 20,
    maxDuration: 90,
    minBeats: 4,
    maxBeats: 12,
    maxBeatDuration: 12,
    maxElements: 40,
    maxKeyframes: 240,
    maxPaths: 8,
    maxDepth: 3,
    allowsCamera: true,
    allowsSprites: true,
  },
};

export function formatRules(format: SceneFormat): FormatRules {
  return RULES[format];
}

/** Scenes saved before formats existed are motion spots. */
export function sceneFormat(scene: { format?: SceneFormat }): SceneFormat {
  return scene.format ?? "spot";
}

/** Paper-cut shorts are vertical by design; every other format may use either stage. */
export function defaultAspectRatio(format: SceneFormat): AspectRatio {
  return format === "paper" ? "9:16" : "16:9";
}

/** The camera viewport at a given zoom, in stage coordinates. */
export function cameraViewport(
  aspectRatio: AspectRatio,
  x: number,
  y: number,
  scale: number,
): { left: number; right: number; top: number; bottom: number } {
  const { width, height } = stageDimensions(aspectRatio);
  const halfWidth = width / (2 * Math.max(0.05, scale));
  const halfHeight = height / (2 * Math.max(0.05, scale));
  return { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight };
}
