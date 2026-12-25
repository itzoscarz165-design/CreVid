import { captionStyleFor } from "./captions.ts";
import type { Scene } from "./scene.ts";
import { safeFrame, stageDimensions } from "./stage.ts";

export interface BrandLogoLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Place the local brand watermark inside the title-safe frame, opposite the captions.
 * Normalized sizing keeps the same visual weight after landscape/portrait conversion.
 */
export function brandLogoLayout(scene: Pick<Scene, "aspectRatio" | "captionStyle" | "brandLogo">): BrandLogoLayout | null {
  if (!scene.brandLogo) return null;
  const stage = stageDimensions(scene.aspectRatio);
  const safe = safeFrame(scene.aspectRatio);
  const safeWidth = safe.right - safe.left;
  const safeHeight = safe.bottom - safe.top;
  let width = Math.min(stage.width * scene.brandLogo.widthFraction, safeWidth * 0.22);
  let height = width / scene.brandLogo.aspectRatio;
  const maxHeight = safeHeight * 0.16;
  if (height > maxHeight) {
    height = maxHeight;
    width = height * scene.brandLogo.aspectRatio;
  }
  const marginX = stage.width * 0.025;
  const marginY = stage.height * 0.025;
  const atTop = captionStyleFor(scene).position !== "top";
  return {
    x: safe.right - marginX - width / 2,
    y: atTop ? safe.top + marginY + height / 2 : safe.bottom - marginY - height / 2,
    width,
    height,
  };
}
