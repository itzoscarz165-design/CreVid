import type { CaptionStyle, FontFamily, Scene } from "./scene.ts";
import { stageDimensions } from "./stage.ts";

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  fontFamily: "sans",
  fontScale: 1,
  position: "bottom",
  background: true,
  color: "light",
  highlight: false,
};

const FONT_FAMILIES: Record<FontFamily, string> = {
  sans: '"Inter Variable", Inter, "Segoe UI", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"SFMono-Regular", Consolas, "Liberation Mono", monospace',
};

export function captionStyleFor(scene: Pick<Scene, "captionStyle">): CaptionStyle {
  return { ...DEFAULT_CAPTION_STYLE, ...scene.captionStyle };
}

export function fontFamilyStack(fontFamily: FontFamily): string {
  return FONT_FAMILIES[fontFamily];
}

export function captionFontSize(scene: Pick<Scene, "aspectRatio" | "captionStyle">): number {
  const stage = stageDimensions(scene.aspectRatio);
  return Math.round(Math.min(stage.width, stage.height) * 0.0244 * captionStyleFor(scene).fontScale);
}

export function captionWords(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

/** Deterministic word timing shared by the interactive player and encoded frames. */
export function activeCaptionWord(text: string, localTime: number, duration: number, highlight: boolean): number {
  const words = captionWords(text);
  if (!highlight || !words.length || duration <= 0) return -1;
  const progress = Math.min(1, Math.max(0, localTime / duration));
  return Math.min(words.length - 1, Math.floor(progress * words.length));
}

function channels(hex: string): number[] {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
}

function composite(foreground: string, background: string, opacity: number): string {
  const front = channels(foreground);
  const back = channels(background);
  return `#${front.map((value, index) => Math.round(value * opacity + back[index] * (1 - opacity)).toString(16).padStart(2, "0")).join("")}`;
}

/** Actual caption colors used by both renderers, including the translucent default backdrop. */
export function captionColors(scene: Scene): { normal: string; highlight: string; backdrop: string } {
  const style = captionStyleFor(scene);
  const backdrop = style.background
    ? composite("#060608", scene.palette.background, 0.86)
    : scene.palette.background;
  return {
    normal: style.color === "light" ? "#E6E6E9" : "#17171A",
    highlight: scene.palette.accent,
    backdrop,
  };
}
