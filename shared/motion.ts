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

/** Advance the interactive clock, wrapping only when the viewer explicitly enables looping. */
export function advancePlaybackTime(
  current: number,
  delta: number,
  duration: number,
  loop: boolean,
): { time: number; ended: boolean } {
  if (!Number.isFinite(duration) || duration <= 0) return { time: 0, ended: true };
  const next = current + Math.max(0, delta);
  if (next < duration) return { time: next, ended: false };
  if (!loop) return { time: duration, ended: true };
  return { time: ((next % duration) + duration) % duration, ended: false };
}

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
    // Spring may overshoot a destination. Keep renderable channels inside the schema's bounds
    // while leaving position and rotation free to carry intentional follow-through.
    scale: clamp(mix("scale"), 0.05, 3),
    opacity: clamp(mix("opacity")),
    rotation: mix("rotation"),
  };
}

/** Bounds for the deliberately small M/L/Z path subset accepted by the scene schema. */
export function pathLocalBounds(d: string): Bounds | null {
  const tokens = d.match(/[MmLlZz]|[-+]?(?:\d*\.)?\d+/g) || [];
  let index = 0;
  let command = "";
  let currentX = 0;
  let currentY = 0;
  let startX = 0;
  let startY = 0;
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  let points = 0;

  const addPoint = (x: number, y: number) => {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    points += 1;
  };

  while (index < tokens.length) {
    const token = tokens[index];
    if (/^[MmLlZz]$/.test(token)) {
      command = token;
      index += 1;
      if (command === "Z" || command === "z") {
        currentX = startX;
        currentY = startY;
        command = "";
      }
      continue;
    }
    if (!/^[MmLl]$/.test(command) || index + 1 >= tokens.length) return null;
    const first = Number(tokens[index]);
    const second = Number(tokens[index + 1]);
    if (!Number.isFinite(first) || !Number.isFinite(second)) return null;
    const relative = command === "m" || command === "l";
    const nextX = relative ? currentX + first : first;
    const nextY = relative ? currentY + second : second;
    if (command === "M" || command === "m") {
      startX = nextX;
      startY = nextY;
    }
    currentX = nextX;
    currentY = nextY;
    addPoint(currentX, currentY);
    index += 2;
    if (command === "M") command = "L";
    if (command === "m") command = "l";
  }

  return points ? { left, right, top, bottom } : null;
}

export function estimateTextWidth(text: string, fontSize: number, fontWeight = 400): number {
  let units = 0;
  for (const character of text) {
    if (/\s/.test(character)) units += 0.28;
    else if (/[ilI.,'’!:;|]/.test(character)) units += 0.3;
    else if (/[mwMW@%&]/.test(character)) units += 0.88;
    else if (/[A-Z]/.test(character)) units += 0.62;
    else if (/[0-9]/.test(character)) units += 0.56;
    else units += 0.5;
  }
  return units * fontSize * (fontWeight >= 600 ? 1.08 : 1);
}

/** Parent transform applied to a child transform (a puppet joint moving its parts). */
export function composeTransforms(parent: Transform, child: Transform): Transform {
  const radians = (parent.rotation * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const scaledX = child.x * parent.scale;
  const scaledY = child.y * parent.scale;
  return {
    x: parent.x + scaledX * cosine - scaledY * sine,
    y: parent.y + scaledX * sine + scaledY * cosine,
    scale: parent.scale * child.scale,
    rotation: parent.rotation + child.rotation,
    opacity: parent.opacity * child.opacity,
  };
}

export interface SampledElement {
  element: Element;
  transform: Transform;
  depth: number;
}

/** Flatten groups into painted leaves with absolute transforms, in paint order. */
export function flattenElements(
  elements: readonly Element[],
  time: number,
  parent?: Transform,
  depth = 0,
): SampledElement[] {
  const sampled: SampledElement[] = [];
  for (const element of elements) {
    const local = sampleTransform(element.keyframes, time);
    const transform = parent ? composeTransforms(parent, local) : local;
    if (element.type === "group") {
      sampled.push(...flattenElements(element.children, time, transform, depth + 1));
    } else {
      sampled.push({ element, transform, depth });
    }
  }
  return sampled;
}

export function elementBounds(element: Element, transform: Transform, time = 0): Bounds {
  if (element.type === "group") {
    const leaves = flattenElements(element.children, time, transform);
    if (!leaves.length) {
      return { left: transform.x, right: transform.x, top: transform.y, bottom: transform.y };
    }
    const childBounds = leaves.map((leaf) => elementBounds(leaf.element, leaf.transform, time));
    return {
      left: Math.min(...childBounds.map((bounds) => bounds.left)),
      right: Math.max(...childBounds.map((bounds) => bounds.right)),
      top: Math.min(...childBounds.map((bounds) => bounds.top)),
      bottom: Math.max(...childBounds.map((bounds) => bounds.bottom)),
    };
  }

  const stroke = "strokeWidth" in element ? element.strokeWidth || 0 : 0;
  if (element.type === "circle") {
    const radius = (element.radius + stroke / 2) * transform.scale;
    return {
      left: transform.x - radius,
      right: transform.x + radius,
      top: transform.y - radius,
      bottom: transform.y + radius,
    };
  }

  let local: Bounds;
  if (element.type === "text") {
    const width = estimateTextWidth(element.text, element.fontSize, element.fontWeight);
    const height = element.fontSize * 1.2;
    const offsetX = element.anchor === "middle" ? -width / 2 : element.anchor === "end" ? -width : 0;
    local = { left: offsetX, right: offsetX + width, top: -height / 2, bottom: height / 2 };
  } else if (element.type === "rect" || element.type === "sprite") {
    const halfWidth = element.width / 2 + stroke / 2;
    const halfHeight = element.height / 2 + stroke / 2;
    local = { left: -halfWidth, right: halfWidth, top: -halfHeight, bottom: halfHeight };
  } else {
    local = pathLocalBounds(element.d) || {
      left: -stroke,
      right: stroke,
      top: -stroke,
      bottom: stroke,
    };
    local = {
      left: local.left - stroke / 2,
      right: local.right + stroke / 2,
      top: local.top - stroke / 2,
      bottom: local.bottom + stroke / 2,
    };
  }

  const radians = (transform.rotation * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const corners = [
    [local.left, local.top],
    [local.right, local.top],
    [local.right, local.bottom],
    [local.left, local.bottom],
  ].map(([x, y]) => {
    const scaledX = x * transform.scale;
    const scaledY = y * transform.scale;
    return {
      x: transform.x + scaledX * cosine - scaledY * sine,
      y: transform.y + scaledX * sine + scaledY * cosine,
    };
  });
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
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
