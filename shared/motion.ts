import type { Element, Keyframe } from "./scene.ts";

export interface Transform {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  rotation: number;
}

export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export function easeValue(ease: Keyframe["ease"], value: number): number {
  const t = clamp(value);
  if (t === 0 || t === 1) return t;
  if (ease === "linear") return t;
  if (ease === "ease-out") return 1 - Math.pow(1 - t, 3);
  if (ease === "ease-in-out") {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  const spring = (n: number) => 1 - Math.exp(-6 * n) * Math.cos(9 * n);
  return spring(t) / spring(1);
}

export function sampleTransform(frames: Keyframe[], time: number): Transform {
  const first = frames[0];
  const last = frames[frames.length - 1];
  if (time <= first.at) return first;
  if (time >= last.at) return last;

  let index = 0;
  while (index < frames.length - 2 && frames[index + 1].at < time) index += 1;
  const from = frames[index];
  const to = frames[index + 1];
  const progress = easeValue(to.ease, (time - from.at) / (to.at - from.at));
  const mix = (key: keyof Transform) => from[key] + (to[key] - from[key]) * progress;

  return {
    x: mix("x"),
    y: mix("y"),
    scale: mix("scale"),
    opacity: mix("opacity"),
    rotation: mix("rotation"),
  };
}

export function elementBounds(element: Element, transform: Transform): Bounds {
  let width = 0;
  let height = 0;
  let offsetX = 0;

  if (element.type === "text") {
    width = element.text.length * element.fontSize * 0.54;
    height = element.fontSize * 1.2;
    if (element.anchor === "middle") offsetX = -width / 2;
    if (element.anchor === "end") offsetX = -width;
  } else if (element.type === "rect") {
    width = element.width;
    height = element.height;
    offsetX = -width / 2;
  } else if (element.type === "circle") {
    width = element.radius * 2;
    height = element.radius * 2;
    offsetX = -element.radius;
  } else {
    width = element.strokeWidth * 2;
    height = element.strokeWidth * 2;
    offsetX = -element.strokeWidth;
  }

  const scaledWidth = width * transform.scale;
  const scaledHeight = height * transform.scale;
  const left = transform.x + offsetX * transform.scale;
  const top = transform.y - scaledHeight / 2;
  return {
    left,
    right: left + scaledWidth,
    top,
    bottom: top + scaledHeight,
  };
}

export function boundsOverlap(a: Bounds, b: Bounds): number {
  const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const area = width * height;
  const smaller = Math.min(
    Math.max(1, (a.right - a.left) * (a.bottom - a.top)),
    Math.max(1, (b.right - b.left) * (b.bottom - b.top)),
  );
  return area / smaller;
}
