import { boundsOverlap, elementBounds, pathLocalBounds, sampleTransform } from "./motion.ts";
import { durationRange, safeFrame } from "./stage.ts";
import type { Bounds } from "./motion.ts";
import type { Beat, Element, QualityCheck, QualityReport, Scene } from "./scene.ts";

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)) as [number, number, number];
}

function rgbToHex(channels: number[]): string {
  return `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const channels = hexToRgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

export function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function compositeHex(foreground: string, background: string, opacity: number): string {
  const alpha = Math.min(1, Math.max(0, opacity));
  const front = hexToRgb(foreground);
  const back = hexToRgb(background);
  return rgbToHex(front.map((channel, index) => channel * alpha + back[index] * (1 - alpha)));
}

function area(bounds: Bounds): number {
  return Math.max(0, bounds.right - bounds.left) * Math.max(0, bounds.bottom - bounds.top);
}

function contains(outer: Bounds, inner: Bounds): boolean {
  const tolerance = 2;
  return inner.left >= outer.left - tolerance && inner.right <= outer.right + tolerance
    && inner.top >= outer.top - tolerance && inner.bottom <= outer.bottom + tolerance;
}

function solidFill(element: Element): string | null {
  if (element.type === "text") return null;
  if (element.type === "path" && element.fill === "none") return null;
  return element.fill;
}

function intentionalTextOverlap(
  scene: Scene,
  textBounds: Bounds,
  shape: Element,
  shapeBounds: Bounds,
  shapeIsUnderlying: boolean,
): boolean {
  if (!shapeIsUnderlying || shape.type === "text") return false;
  const fill = solidFill(shape);
  if (!fill) return false;
  if (contains(shapeBounds, textBounds)) return true;
  const isLargeQuietBackdrop = area(shapeBounds) > area(textBounds) * 1.5
    && contrastRatio(fill, scene.palette.background) < 1.8;
  return isLargeQuietBackdrop;
}

function textBackdrop(scene: Scene, beat: Beat, textIndex: number, time: number): string {
  const textElement = beat.elements[textIndex];
  if (textElement.type !== "text") return scene.palette.background;
  const textTransform = sampleTransform(textElement.keyframes, time);
  const textBounds = elementBounds(textElement, textTransform);
  let background = scene.palette.background;

  for (let index = 0; index < textIndex; index += 1) {
    const candidate = beat.elements[index];
    const fill = solidFill(candidate);
    if (!fill) continue;
    const transform = sampleTransform(candidate.keyframes, time);
    if (transform.opacity < 0.08) continue;
    const bounds = elementBounds(candidate, transform);
    if (contains(bounds, textBounds)) background = compositeHex(fill, background, transform.opacity);
  }
  return background;
}

function result(
  id: QualityCheck["id"],
  label: string,
  issues: string[],
  success: string,
): QualityCheck {
  return {
    id,
    label,
    status: issues.length ? "fail" : "pass",
    detail: issues.length ? issues.slice(0, 2).join(" · ") : success,
  };
}

function reviewTimeline(scene: Scene): QualityCheck {
  const issues: string[] = [];
  const total = scene.beats.reduce((sum, beat) => sum + beat.duration, 0);
  const limit = durationRange(scene.aspectRatio);
  if (scene.duration < limit.min || scene.duration > limit.max) {
    issues.push(`Total runtime must be ${limit.min}–${limit.max} seconds for ${scene.aspectRatio}`);
  }
  if (Math.abs(total - scene.duration) > 0.01) issues.push("Beat durations do not match scene runtime");

  for (const beat of scene.beats) {
    const times = beat.elements.flatMap((element) => element.keyframes.map((frame) => frame.at));
    if (times.some((time) => time > beat.duration + 0.001)) {
      issues.push(`${beat.id} has a keyframe past its endpoint`);
    }
    if (Math.max(...times) < beat.duration - 0.25) {
      issues.push(`${beat.id} ends before its final movement is complete`);
    }
  }
  return result(
    "timeline",
    "Timeline",
    issues,
    `${scene.beats.length} beats · ${scene.duration.toFixed(1)}s · no overruns`,
  );
}

function reviewComposition(scene: Scene): QualityCheck {
  const issues: string[] = [];
  const safeBounds = safeFrame(scene.aspectRatio);
  for (const beat of scene.beats) {
    const times = Array.from(
      new Set([0, beat.duration / 2, beat.duration, ...beat.elements.flatMap((element) => element.keyframes.map((frame) => frame.at))]),
    );
    const midpointTextBounds = new Map<string, Bounds>();

    for (const element of beat.elements) {
      if (element.type === "path" && !pathLocalBounds(element.d)) {
        issues.push(`${element.id} has invalid path geometry`);
        continue;
      }
      for (const time of times) {
        const transform = sampleTransform(element.keyframes, time);
        if (transform.opacity < 0.08) continue;
        const bounds = elementBounds(element, transform);
        if (bounds.left < safeBounds.left || bounds.right > safeBounds.right || bounds.top < safeBounds.top || bounds.bottom > safeBounds.bottom) {
          issues.push(`${element.id} leaves the safe frame in ${beat.id}`);
          break;
        }
        if (element.type === "text" && time === beat.duration / 2) midpointTextBounds.set(element.id, bounds);
      }
    }

    const texts = beat.elements.filter((element) => element.type === "text");
    for (let first = 0; first < texts.length; first += 1) {
      for (let second = first + 1; second < texts.length; second += 1) {
        const a = midpointTextBounds.get(texts[first].id);
        const b = midpointTextBounds.get(texts[second].id);
        if (a && b && boundsOverlap(a, b) > 0.18) issues.push(`${texts[first].id} overlaps ${texts[second].id}`);
      }
    }

    for (let textIndex = 0; textIndex < beat.elements.length; textIndex += 1) {
      const textElement = beat.elements[textIndex];
      if (textElement.type !== "text") continue;
      for (let shapeIndex = 0; shapeIndex < beat.elements.length; shapeIndex += 1) {
        if (shapeIndex === textIndex) continue;
        const shape = beat.elements[shapeIndex];
        if (shape.type === "text") continue;
        for (const time of times) {
          const textTransform = sampleTransform(textElement.keyframes, time);
          const shapeTransform = sampleTransform(shape.keyframes, time);
          if (textTransform.opacity < 0.08 || shapeTransform.opacity < 0.08) continue;
          const textBounds = elementBounds(textElement, textTransform);
          const shapeBounds = elementBounds(shape, shapeTransform);
          if (boundsOverlap(textBounds, shapeBounds) <= 0.08) continue;
          if (!intentionalTextOverlap(scene, textBounds, shape, shapeBounds, shapeIndex < textIndex)) {
            issues.push(`${textElement.id} collides with ${shape.id}`);
            break;
          }
        }
      }
    }
  }
  return result("composition", "Safe composition", issues, "Clear type · no prop collisions · title-safe frames");
}

function reviewMotion(scene: Scene): QualityCheck {
  const issues: string[] = [];
  for (const beat of scene.beats) {
    const openingVisible = beat.elements.some((element) => sampleTransform(element.keyframes, 0.8).opacity > 0.1);
    if (!openingVisible) issues.push(`${beat.id} has a blank opening`);

    const moves = beat.elements.some((element) => {
      const first = element.keyframes[0];
      return element.keyframes.slice(1).some((frame) =>
        (["x", "y", "scale", "opacity", "rotation"] as const).some((key) => frame[key] !== first[key]),
      );
    });
    if (!moves) issues.push(`${beat.id} is completely static`);

    const hasEasing = beat.elements.some((element) =>
      element.keyframes.slice(1).some((frame) => frame.ease !== "linear"),
    );
    if (!hasEasing) issues.push(`${beat.id} needs intentional easing`);

    const times = Array.from(
      new Set([0, beat.duration, ...beat.elements.flatMap((element) => element.keyframes.map((frame) => frame.at))]),
    ).sort((a, b) => a - b);
    const longestHold = Math.max(...times.slice(1).map((time, index) => time - times[index]));
    if (longestHold > 1.8) issues.push(`${beat.id} has a ${longestHold.toFixed(1)}s dead hold`);
  }
  return result("motion", "Purposeful motion", issues, "No blank openings · eased movement in every beat");
}

function reviewLegibility(scene: Scene): QualityCheck {
  const issues: string[] = [];
  for (const beat of scene.beats) {
    for (let index = 0; index < beat.elements.length; index += 1) {
      const element = beat.elements[index];
      if (element.type !== "text") continue;
      if (element.fontSize < 28) issues.push(`${element.id} is below 28px`);
      if (element.text.length > 48) issues.push(`${element.id} has too much copy`);
      const backdrop = textBackdrop(scene, beat, index, beat.duration / 2);
      const contrast = contrastRatio(element.fill, backdrop);
      if (contrast < 4.5) issues.push(`${element.id} contrast is ${contrast.toFixed(1)}:1`);
    }
  }
  const minimum = Math.min(
    ...scene.beats.flatMap((beat) =>
      beat.elements.filter((element) => element.type === "text").map((element) => element.fontSize),
    ),
  );
  return result(
    "legibility",
    "Legibility",
    issues,
    `Type ≥ ${Number.isFinite(minimum) ? minimum : 28}px · surface-aware contrast ≥ 4.5:1`,
  );
}

function reviewCaptions(scene: Scene): QualityCheck {
  const issues: string[] = [];
  if (!scene.captions) issues.push("Captions must be enabled");
  for (const beat of scene.beats) {
    if (beat.narration.trim().length < 12) issues.push(`${beat.id} needs useful narration`);
    if (beat.narration.length > 160) issues.push(`${beat.id} narration is too long`);
  }
  return result(
    "captions",
    "Narration & captions",
    issues,
    `Caption copy ready for all ${scene.beats.length} beats`,
  );
}

function reviewPerformance(scene: Scene): QualityCheck {
  const issues: string[] = [];
  for (const beat of scene.beats) {
    if (beat.elements.length > 8) issues.push(`${beat.id} exceeds 8 rendered elements`);
    const paths = beat.elements.filter((element) => element.type === "path").length;
    if (paths > 2) issues.push(`${beat.id} has too many path repaints`);
    const frames = beat.elements.reduce((sum, element) => sum + element.keyframes.length, 0);
    if (frames > 56) issues.push(`${beat.id} exceeds its keyframe budget`);
  }
  return result("performance", "Render budget", issues, "Vector only · ≤ 8 elements and 56 keyframes per beat");
}

export function reviewScene(scene: Scene): QualityReport {
  const checks = [
    reviewTimeline(scene),
    reviewComposition(scene),
    reviewMotion(scene),
    reviewLegibility(scene),
    reviewCaptions(scene),
    reviewPerformance(scene),
  ];
  const passed = checks.filter((check) => check.status === "pass").length;
  return {
    status: passed === checks.length ? "passed" : "failed",
    score: Math.round((passed / checks.length) * 100),
    checks,
    reviewedAt: new Date().toISOString(),
  };
}

export class SceneQualityError extends Error {
  report: QualityReport;

  constructor(report: QualityReport) {
    super("The scene did not pass CreVid quality control");
    this.name = "SceneQualityError";
    this.report = report;
  }
}

export function assertSceneQuality(scene: Scene): QualityReport {
  const report = reviewScene(scene);
  if (report.status === "failed") throw new SceneQualityError(report);
  return report;
}

export function beatStart(scene: Scene, beat: Beat): number {
  return scene.beats.slice(0, scene.beats.indexOf(beat)).reduce((sum, item) => sum + item.duration, 0);
}
