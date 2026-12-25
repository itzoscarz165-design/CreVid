import { cameraViewport, formatRules, sceneFormat } from "./format.ts";
import type { FormatRules } from "./format.ts";
import { boundsOverlap, elementBounds, flattenElements, pathLocalBounds, sampleTransform } from "./motion.ts";
import type { Bounds, SampledElement } from "./motion.ts";
import type { Beat, Element, Keyframe, QualityCheck, QualityReport, Scene } from "./scene.ts";
import { safeFrame, stageDimensions } from "./stage.ts";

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

/** Solid paint that can be reasoned about for contrast. Sprites and groups are not solid paint. */
function solidFill(element: Element): string | null {
  if (element.type === "text" || element.type === "group" || element.type === "sprite") return null;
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

function textBackdrop(scene: Scene, leaves: SampledElement[], textIndex: number): string {
  const textBounds = elementBounds(leaves[textIndex].element, leaves[textIndex].transform);
  let background = scene.palette.background;
  for (let index = 0; index < textIndex; index += 1) {
    const leaf = leaves[index];
    const fill = solidFill(leaf.element);
    if (!fill || leaf.transform.opacity < 0.08) continue;
    const bounds = elementBounds(leaf.element, leaf.transform);
    if (contains(bounds, textBounds)) background = compositeHex(fill, background, leaf.transform.opacity);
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

function keyframesOf(element: Element): Keyframe[] {
  if (element.type !== "group") return element.keyframes;
  return [...element.keyframes, ...element.children.flatMap(keyframesOf)];
}

function beatKeyframes(beat: Beat): Keyframe[] {
  return [...(beat.camera ?? []), ...beat.elements.flatMap(keyframesOf)];
}

function groupDepth(element: Element): number {
  if (element.type !== "group") return 0;
  return 1 + Math.max(...element.children.map(groupDepth));
}

function sampledTimes(beat: Beat): number[] {
  return Array.from(new Set([
    0,
    beat.duration / 2,
    beat.duration,
    ...beatKeyframes(beat).map((frame) => frame.at),
  ])).filter((time) => time >= 0 && time <= beat.duration).sort((a, b) => a - b);
}

/** Sample transitions as well as keys so brief copy collisions and contrast changes are visible. */
function textReviewTimes(beat: Beat): number[] {
  const keys = sampledTimes(beat);
  const times = new Set<number>(keys);
  for (let index = 0; index < keys.length - 1; index += 1) {
    const from = keys[index];
    const to = keys[index + 1];
    const span = Math.max(1, Math.ceil((to - from) * 4));
    for (let step = 1; step < span; step += 1) times.add(from + ((to - from) * step) / span);
  }
  return [...times].sort((a, b) => a - b);
}

function reviewTimeline(scene: Scene, rules: FormatRules): QualityCheck {
  const issues: string[] = [];
  const total = scene.beats.reduce((sum, beat) => sum + beat.duration, 0);
  if (scene.duration < rules.minDuration || scene.duration > rules.maxDuration) {
    issues.push(`Runtime must be ${rules.minDuration}–${rules.maxDuration}s for the ${sceneFormat(scene)} format`);
  }
  if (Math.abs(total - scene.duration) > 0.01) issues.push("Beat durations do not match scene runtime");
  if (scene.beats.length < rules.minBeats || scene.beats.length > rules.maxBeats) {
    issues.push(`${sceneFormat(scene)} scenes use ${rules.minBeats}–${rules.maxBeats} beats`);
  }

  for (const beat of scene.beats) {
    if (beat.duration > rules.maxBeatDuration) issues.push(`${beat.id} is longer than ${rules.maxBeatDuration}s`);
    const times = beatKeyframes(beat).map((frame) => frame.at);
    if (times.some((time) => time > beat.duration + 0.001)) {
      issues.push(`${beat.id} has a keyframe past its endpoint`);
    }
    if (Math.max(0, ...times) < beat.duration - 0.25) {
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

function reviewCamera(scene: Scene, beat: Beat, rules: FormatRules, issues: string[]): void {
  if (!beat.camera) return;
  if (!rules.allowsCamera) {
    issues.push(`${beat.id} uses a camera, which the ${sceneFormat(scene)} format does not allow`);
    return;
  }
  const { width, height } = stageDimensions(scene.aspectRatio);
  // Sample between keyframes too: a pan can leave the stage mid-move even when both keys are legal.
  const frames = beat.camera;
  const samples: { x: number; y: number; scale: number }[] = [];
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index];
    samples.push(frame);
    const next = frames[index + 1];
    if (!next) break;
    const span = Math.max(1, Math.ceil((next.at - frame.at) * 4));
    for (let step = 1; step < span; step += 1) {
      const ratio = step / span;
      samples.push({
        x: frame.x + (next.x - frame.x) * ratio,
        y: frame.y + (next.y - frame.y) * ratio,
        scale: frame.scale + (next.scale - frame.scale) * ratio,
      });
    }
  }
  for (const frame of samples) {
    if (frame.scale < 0.999) {
      issues.push(`${beat.id} camera zooms out past the stage`);
      break;
    }
    const view = cameraViewport(scene.aspectRatio, frame.x, frame.y, frame.scale);
    if (view.left < -0.5 || view.right > width + 0.5 || view.top < -0.5 || view.bottom > height + 0.5) {
      issues.push(`${beat.id} camera reveals empty stage outside the frame`);
      break;
    }
  }
}

/** Copy and its short-form cards must remain inside the zoomed view, not just the outer safe frame. */
function cameraTextIssues(scene: Scene, beat: Beat): string[] {
  if (!beat.camera) return [];
  const frames = beat.camera;
  for (const time of textReviewTimes(beat)) {
    const frame = sampleTransform(frames, time);
    const view = cameraViewport(scene.aspectRatio, frame.x, frame.y, frame.scale);
    for (const leaf of flattenElements(beat.elements, time)) {
      const overlayCard = /(?:hook-(?:card|shadow)|chapter-card)$/.test(leaf.element.id);
      if ((leaf.element.type !== "text" && !overlayCard) || leaf.transform.opacity < 0.08) continue;
      const bounds = elementBounds(leaf.element, leaf.transform, time);
      if (!contains(view, bounds)) return [`${leaf.element.id} leaves the camera frame in ${beat.id}`];
    }
  }
  return [];
}

/** Every joint must stay closed: its paint has to reach the pivot it rotates around. */
function jointGaps(beat: Beat): string[] {
  const issues: string[] = [];
  const times = sampledTimes(beat);
  const visit = (element: Element) => {
    if (element.type !== "group") return;
    for (const time of times) {
      // Measured in the joint's own frame: a limb that does not reach 0,0 tears open at the pivot
      // the moment the shot swings it.
      const parts = flattenElements(element.children, time);
      if (parts.length === 0) continue;
      const closed = parts.some((part) => {
        const bounds = elementBounds(part.element, part.transform, time);
        return bounds.left - 0.5 <= 0 && bounds.right + 0.5 >= 0 && bounds.top - 0.5 <= 0 && bounds.bottom + 0.5 >= 0;
      });
      if (!closed) {
        issues.push(`${beat.id} joint ${element.id} leaves a gap at its pivot`);
        break;
      }
    }
    element.children.forEach(visit);
  };
  beat.elements.forEach(visit);
  return issues;
}

function reviewComposition(scene: Scene, rules: FormatRules): QualityCheck {
  const issues: string[] = [];
  const safeBounds = safeFrame(scene.aspectRatio);

  for (const beat of scene.beats) {
    reviewCamera(scene, beat, rules, issues);
    issues.push(...cameraTextIssues(scene, beat));
    if (rules.maxDepth > 0) issues.push(...jointGaps(beat));
    const times = sampledTimes(beat);

    for (const time of times) {
      const leaves = flattenElements(beat.elements, time);
      for (const leaf of leaves) {
        if (leaf.transform.opacity < 0.08) continue;
        if (leaf.element.type === "path" && !pathLocalBounds(leaf.element.d)) {
          issues.push(`${leaf.element.id} has invalid path geometry`);
          break;
        }
        const bounds = elementBounds(leaf.element, leaf.transform);
        if (bounds.left < safeBounds.left || bounds.right > safeBounds.right
          || bounds.top < safeBounds.top || bounds.bottom > safeBounds.bottom) {
          issues.push(`${leaf.element.id} leaves the safe frame in ${beat.id}`);
          break;
        }
      }
    }

    for (const time of textReviewTimes(beat)) {
      const leaves = flattenElements(beat.elements, time);
      const textBounds = new Map<string, Bounds>();
      for (const leaf of leaves) {
        if (leaf.element.type === "text" && leaf.transform.opacity >= 0.08) {
          textBounds.set(leaf.element.id, elementBounds(leaf.element, leaf.transform));
        }
      }
      const textIds = [...textBounds.keys()];
      for (let first = 0; first < textIds.length; first += 1) {
        for (let second = first + 1; second < textIds.length; second += 1) {
          const a = textBounds.get(textIds[first]);
          const b = textBounds.get(textIds[second]);
          if (a && b && boundsOverlap(a, b) > 0.18) {
            issues.push(`${textIds[first]} overlaps ${textIds[second]} in ${beat.id} at ${time.toFixed(2)}s`);
          }
        }
      }
    }

    for (const time of textReviewTimes(beat)) {
      const leaves = flattenElements(beat.elements, time);
      for (let textIndex = 0; textIndex < leaves.length; textIndex += 1) {
        const textLeaf = leaves[textIndex];
        if (textLeaf.element.type !== "text" || textLeaf.transform.opacity < 0.08) continue;
        const bounds = elementBounds(textLeaf.element, textLeaf.transform);
        for (let shapeIndex = 0; shapeIndex < leaves.length; shapeIndex += 1) {
          if (shapeIndex === textIndex) continue;
          const shapeLeaf = leaves[shapeIndex];
          if (shapeLeaf.element.type === "text" || shapeLeaf.transform.opacity < 0.08) continue;
          const shapeBounds = elementBounds(shapeLeaf.element, shapeLeaf.transform);
          if (boundsOverlap(bounds, shapeBounds) <= 0.08) continue;
          if (!intentionalTextOverlap(scene, bounds, shapeLeaf.element, shapeBounds, shapeIndex < textIndex)) {
            issues.push(`${textLeaf.element.id} collides with ${shapeLeaf.element.id}`);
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
    const opening = flattenElements(beat.elements, 0.8);
    if (!opening.some((leaf) => leaf.transform.opacity > 0.1)) issues.push(`${beat.id} has a blank opening`);

    const earlier = flattenElements(beat.elements, 0.15);
    const later = flattenElements(beat.elements, Math.max(0.2, beat.duration - 0.05));
    const moves = earlier.some((leaf, index) => {
      const other = later[index];
      if (!other) return true;
      return (["x", "y", "scale", "opacity", "rotation"] as const).some(
        (key) => Math.abs(leaf.transform[key] - other.transform[key]) > 0.01,
      );
    });
    const cameraMoves = Boolean(beat.camera) && beat.camera!.some((frame, index) => {
      const first = beat.camera![0];
      return index > 0 && (frame.x !== first.x || frame.y !== first.y || frame.scale !== first.scale);
    });
    if (!moves && !cameraMoves) issues.push(`${beat.id} is completely static`);

    const leaves = beat.elements.flatMap((element) => (element.type === "group" ? [element, ...element.children] : [element]));
    const hasEasing = leaves.some((element) => element.keyframes.slice(1).some((frame) => frame.ease !== "linear"));
    if (!hasEasing) issues.push(`${beat.id} needs intentional easing`);

    const times = Array.from(new Set([0, beat.duration, ...beatKeyframes(beat).map((frame) => frame.at)]))
      .sort((a, b) => a - b);
    const longestHold = Math.max(...times.slice(1).map((time, index) => time - times[index]));
    if (longestHold > 1.8) issues.push(`${beat.id} has a ${longestHold.toFixed(1)}s dead hold`);
  }
  return result("motion", "Purposeful motion", issues, "No blank openings · eased movement in every beat");
}

function reviewLegibility(scene: Scene): QualityCheck {
  const issues: string[] = [];
  const sizes: number[] = [];
  const checkedText = new Set<string>();
  const contrastFailures = new Set<string>();

  for (const beat of scene.beats) {
    for (const time of textReviewTimes(beat)) {
      const leaves = flattenElements(beat.elements, time);
      for (let index = 0; index < leaves.length; index += 1) {
        const leaf = leaves[index];
        if (leaf.element.type !== "text" || leaf.transform.opacity < 0.08) continue;
        const text = leaf.element;
        if (!checkedText.has(text.id)) {
          checkedText.add(text.id);
          sizes.push(text.fontSize);
          if (text.fontSize < 28) issues.push(`${text.id} is below 28px`);
          if (text.text.length > 48) issues.push(`${text.id} has too much copy`);
        }
        const backdrop = textBackdrop(scene, leaves, index);
        const contrast = contrastRatio(text.fill, backdrop);
        if (contrast < 4.5 && !contrastFailures.has(text.id)) {
          contrastFailures.add(text.id);
          issues.push(`${text.id} contrast is ${contrast.toFixed(1)}:1 in ${beat.id} at ${time.toFixed(2)}s`);
        }
      }
    }
  }
  const minimum = sizes.length ? Math.min(...sizes) : 28;
  return result(
    "legibility",
    "Legibility",
    issues,
    `Type ≥ ${minimum}px · surface-aware contrast ≥ 4.5:1`,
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

function reviewPerformance(scene: Scene, rules: FormatRules): QualityCheck {
  const issues: string[] = [];

  for (const beat of scene.beats) {
    const leaves = flattenElements(beat.elements, 0);
    if (leaves.length > rules.maxElements) {
      issues.push(`${beat.id} exceeds ${rules.maxElements} rendered elements`);
    }
    const frames = beatKeyframes(beat).length;
    if (frames > rules.maxKeyframes) issues.push(`${beat.id} exceeds its keyframe budget`);
    const paths = leaves.filter((leaf) => leaf.element.type === "path").length;
    if (paths > rules.maxPaths) issues.push(`${beat.id} has too many path repaints`);

    const depth = Math.max(0, ...beat.elements.map(groupDepth));
    if (depth > rules.maxDepth) issues.push(`${beat.id} nests groups deeper than ${rules.maxDepth}`);
    if (!rules.allowsSprites && leaves.some((leaf) => leaf.element.type === "sprite")) {
      issues.push(`${beat.id} uses a sprite, which the ${sceneFormat(scene)} format does not allow`);
    }
  }

  const budget = `${rules.maxElements} elements · ${rules.maxKeyframes} keyframes per beat`;
  return result("performance", "Render budget", issues, `Vector only · ≤ ${budget}`);
}

export function reviewScene(scene: Scene): QualityReport {
  const rules = formatRules(sceneFormat(scene));
  const checks = [
    reviewTimeline(scene, rules),
    reviewComposition(scene, rules),
    reviewMotion(scene),
    reviewLegibility(scene),
    reviewCaptions(scene),
    reviewPerformance(scene, rules),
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
