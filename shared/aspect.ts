import { sceneSchema } from "./scene.ts";
import type { Element, Keyframe, Scene } from "./scene.ts";
import type { AspectRatio } from "./stage.ts";
import { safeFrame } from "./stage.ts";

function scalePath(path: string, scale: number): string {
  return path.replace(/[-+]?(?:\d*\.)?\d+/g, (value) => String(Number((Number(value) * scale).toFixed(3))));
}

function mapFrame(frame: Keyframe, scale: number, root: boolean, sourceCenter: { x: number; y: number }, targetCenter: { x: number; y: number }): Keyframe {
  return {
    ...frame,
    x: root ? targetCenter.x + (frame.x - sourceCenter.x) * scale : frame.x * scale,
    y: root ? targetCenter.y + (frame.y - sourceCenter.y) * scale : frame.y * scale,
  };
}

function convertElement(
  element: Element,
  scale: number,
  root: boolean,
  sourceCenter: { x: number; y: number },
  targetCenter: { x: number; y: number },
): void {
  element.keyframes = element.keyframes.map((frame) => mapFrame(frame, scale, root, sourceCenter, targetCenter));
  if (element.type === "text") {
    // Keep small copy readable; the quality reviewer still checks the resulting bounds and collisions.
    element.fontSize = Math.min(96, Math.max(28, Math.round(element.fontSize * scale)));
  } else if (element.type === "rect") {
    element.width = Math.max(1, element.width * scale);
    element.height = Math.max(1, element.height * scale);
    element.radius = Math.min(80, element.radius * scale);
    if (element.strokeWidth !== undefined) element.strokeWidth = Math.max(0, element.strokeWidth * scale);
  } else if (element.type === "circle") {
    element.radius = Math.max(2, element.radius * scale);
    if (element.strokeWidth !== undefined) element.strokeWidth = Math.max(0, element.strokeWidth * scale);
  } else if (element.type === "path") {
    element.d = scalePath(element.d, scale);
    element.strokeWidth = Math.max(1, element.strokeWidth * scale);
  } else if (element.type === "sprite") {
    element.width = Math.max(1, element.width * scale);
    element.height = Math.max(1, element.height * scale);
  }
  if (element.type === "group") {
    element.children.forEach((child) => convertElement(child, scale, false, sourceCenter, targetCenter));
  }
}

/**
 * Fit the complete source safe frame into the target safe frame with uniform scaling and letterboxing.
 * No content is cropped. Cameras are normalized because their viewport semantics are stage-specific.
 */
export function convertSceneAspect(scene: Scene, target: AspectRatio): Scene {
  if (scene.aspectRatio === target) return sceneSchema.parse(structuredClone(scene));
  const sourceSafe = safeFrame(scene.aspectRatio);
  const targetSafe = safeFrame(target);
  const sourceWidth = sourceSafe.right - sourceSafe.left;
  const sourceHeight = sourceSafe.bottom - sourceSafe.top;
  const targetWidth = targetSafe.right - targetSafe.left;
  const targetHeight = targetSafe.bottom - targetSafe.top;
  const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const sourceCenter = {
    x: (sourceSafe.left + sourceSafe.right) / 2,
    y: (sourceSafe.top + sourceSafe.bottom) / 2,
  };
  const targetCenter = {
    x: (targetSafe.left + targetSafe.right) / 2,
    y: (targetSafe.top + targetSafe.bottom) / 2,
  };
  const next = structuredClone(scene);
  next.aspectRatio = target;
  for (const beat of next.beats) {
    beat.elements.forEach((element) => convertElement(element, scale, true, sourceCenter, targetCenter));
    delete beat.camera;
  }
  return sceneSchema.parse(next);
}
