import { cameraViewport, formatRules, sceneFormat } from "./format.ts";
import type { FormatRules } from "./format.ts";
import { captionColors, captionFontSize, captionStyleFor } from "./captions.ts";
import { boundsOverlap, elementBounds, flattenElements, pathLocalBounds, sampleTransform } from "./motion.ts";
import type { Bounds, SampledElement, Transform } from "./motion.ts";
import type { Beat, Element, Keyframe, QualityCheck, QualityIssue, QualityReport, Scene } from "./scene.ts";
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
  scene: Scene,
): QualityCheck {
  return {
    id,
    label,
    status: issues.length ? "fail" : "pass",
    detail: issues.length ? issues.slice(0, 2).join(" · ") : success,
    issues: issues.map((message, index) => locateQualityIssue(scene, id, message, index)),
  };
}

function keyframeListsOf(element: Element): Keyframe[][] {
  return [element.keyframes, ...(element.type === "group" ? element.children.flatMap(keyframeListsOf) : [])];
}

function motionKeyframeLists(beat: Beat): Keyframe[][] {
  return [...(beat.camera ? [beat.camera] : []), ...beat.elements.flatMap(keyframeListsOf)];
}

function beatKeyframes(beat: Beat): Keyframe[] {
  return motionKeyframeLists(beat).flat();
}

function groupDepth(element: Element): number {
  if (element.type !== "group") return 0;
  return 1 + Math.max(...element.children.map(groupDepth));
}

function keyframeTimes(beat: Beat): number[] {
  return Array.from(new Set([
    0,
    beat.duration / 2,
    beat.duration,
    ...beatKeyframes(beat).map((frame) => frame.at),
  ])).filter((time) => time >= 0 && time <= beat.duration).sort((a, b) => a - b);
}

/** Exact stationary points of the shared spring curve, where overshoot reaches its extrema. */
function springExtremaTimes(frames: Keyframe[]): number[] {
  const times: number[] = [];
  for (let index = 1; index < frames.length; index += 1) {
    const from = frames[index - 1];
    const to = frames[index];
    if (to.ease !== "spring") continue;
    for (let root = 1; root <= 3; root += 1) {
      const progress = (root * Math.PI - Math.atan(2 / 3)) / 9;
      if (progress > 0 && progress < 1) times.push(from.at + (to.at - from.at) * progress);
    }
  }
  return times;
}

/**
 * Review rendered transitions, not just authoring keys. Regular samples catch brief collisions;
 * spring extrema add the exact overshoot peaks that a fixed frame rate could otherwise miss.
 */
function reviewTimes(beat: Beat): number[] {
  const keys = keyframeTimes(beat);
  const times = new Set<number>(keys);
  for (let index = 0; index < keys.length - 1; index += 1) {
    const from = keys[index];
    const to = keys[index + 1];
    const span = Math.max(1, Math.ceil((to - from) * 4));
    for (let step = 1; step < span; step += 1) times.add(from + ((to - from) * step) / span);
  }
  for (const frames of motionKeyframeLists(beat)) {
    for (const time of springExtremaTimes(frames)) times.add(time);
  }
  return [...times].filter((time) => time >= 0 && time <= beat.duration).sort((a, b) => a - b);
}

function issueSuggestion(check: QualityCheck["id"], message: string): string {
  if (check === "timeline") return "Adjust the beat durations or keyframe endpoints so the timeline matches the format contract.";
  if (check === "composition") {
    if (message.includes("joint")) return "Extend the joint artwork back to its pivot so the limb stays closed throughout the move.";
    if (message.includes("overlap") || message.includes("collides")) return "Separate the copy and props, or move the underlying card behind the text.";
    return "Move the element inside the title-safe frame or adjust the camera at the inspected timestamp.";
  }
  if (check === "motion") {
    if (message.includes("blank")) return "Bring a meaningful element to visible opacity before 0.8 seconds.";
    if (message.includes("easing")) return "Use ease-out, ease-in-out, or a controlled spring on a destination keyframe.";
    return "Add visible eased movement or shorten the static hold to 1.8 seconds or less.";
  }
  if (check === "legibility") {
    if (message.includes("below")) return "Increase the text to at least 28px while preserving its layout.";
    if (message.includes("copy")) return "Shorten the text to 48 characters or fewer.";
    return "Increase text-to-surface contrast to at least 4.5:1 at this frame.";
  }
  if (check === "captions") {
    if (message.includes("contrast") || message.includes("px")) return "Choose a larger caption size, a contrasting text color, or a solid caption background.";
    return "Keep narration useful and between 12 and 160 characters for this beat.";
  }
  return "Reduce the rendered elements, keyframes, paths, nesting, or unsupported assets in this beat.";
}

function locateQualityIssue(scene: Scene, check: QualityCheck["id"], message: string, index: number): QualityIssue {
  const beat = scene.beats.find((item) => message.startsWith(`${item.id} `) || message.includes(` in ${item.id}`));
  const elementIds: string[] = [];
  const collect = (element: Element): void => {
    elementIds.push(element.id);
    if (element.type === "group") element.children.forEach(collect);
  };
  scene.beats.forEach((item) => item.elements.forEach(collect));
  const elementId = elementIds.filter((id) => message.includes(id)).sort((a, b) => b.length - a.length)[0];
  const explicitTime = message.match(/\b(?:at|from) (\d+(?:\.\d+)?)s/);
  let time = explicitTime ? Number(explicitTime[1]) : check === "motion" && message.includes("blank opening") ? 0.8 : 0;
  if (!explicitTime && beat && elementId) {
    const firstVisible = reviewTimes(beat).find((sampleTime) => flattenElements(beat.elements, sampleTime)
      .some((leaf) => leaf.element.id === elementId && leaf.transform.opacity >= 0.08));
    if (firstVisible !== undefined) time = firstVisible;
  }
  return {
    id: `${check}-${index + 1}`,
    message,
    ...(beat ? { beatId: beat.id } : {}),
    ...(elementId ? { elementId } : {}),
    time: beat ? Math.min(beat.duration, Math.max(0, time)) : 0,
    suggestion: issueSuggestion(check, message),
  };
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
    scene,
  );
}

function reviewCamera(scene: Scene, beat: Beat, rules: FormatRules, issues: string[]): void {
  if (!beat.camera) return;
  if (!rules.allowsCamera) {
    issues.push(`${beat.id} uses a camera, which the ${sceneFormat(scene)} format does not allow`);
    return;
  }
  const { width, height } = stageDimensions(scene.aspectRatio);
  // Sample the same eased camera transform used by the player and exporter.
  const frames = beat.camera;
  for (const time of reviewTimes(beat)) {
    const frame = sampleTransform(frames, time);
    if (frame.scale < 0.999) {
      issues.push(`${beat.id} camera zooms out past the stage at ${time.toFixed(2)}s`);
      break;
    }
    const view = cameraViewport(scene.aspectRatio, frame.x, frame.y, frame.scale);
    if (view.left < -0.5 || view.right > width + 0.5 || view.top < -0.5 || view.bottom > height + 0.5) {
      issues.push(`${beat.id} camera reveals empty stage outside the frame at ${time.toFixed(2)}s`);
      break;
    }
  }
}

/** Copy and its short-form cards must remain inside the zoomed view, not just the outer safe frame. */
function cameraTextIssues(scene: Scene, beat: Beat): string[] {
  if (!beat.camera) return [];
  const frames = beat.camera;
  for (const time of reviewTimes(beat)) {
    const frame = sampleTransform(frames, time);
    const view = cameraViewport(scene.aspectRatio, frame.x, frame.y, frame.scale);
    for (const leaf of flattenElements(beat.elements, time)) {
      const overlayCard = /(?:hook-(?:card|shadow)|chapter-card)$/.test(leaf.element.id);
      if ((leaf.element.type !== "text" && !overlayCard) || leaf.transform.opacity < 0.08) continue;
      const bounds = elementBounds(leaf.element, leaf.transform, time);
      if (!contains(view, bounds)) return [`${leaf.element.id} leaves the camera frame in ${beat.id} at ${time.toFixed(2)}s`];
    }
  }
  return [];
}

/** Every joint must stay closed: its paint has to reach the pivot it rotates around. */
function jointGaps(beat: Beat): string[] {
  const issues: string[] = [];
  const times = reviewTimes(beat);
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
        issues.push(`${beat.id} joint ${element.id} leaves a gap at its pivot at ${time.toFixed(2)}s`);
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
    const times = reviewTimes(beat);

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
          issues.push(`${leaf.element.id} leaves the safe frame in ${beat.id} at ${time.toFixed(2)}s`);
          break;
        }
      }
    }

    for (const time of reviewTimes(beat)) {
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

    for (const time of reviewTimes(beat)) {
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
            issues.push(`${textLeaf.element.id} collides with ${shapeLeaf.element.id} in ${beat.id} at ${time.toFixed(2)}s`);
            break;
          }
        }
      }
    }
  }

  return result("composition", "Safe composition", issues, "Clear type · no prop collisions · title-safe frames", scene);
}

interface MotionSnapshot {
  leaves: SampledElement[];
  camera: Transform | null;
}

function motionSnapshot(beat: Beat, time: number): MotionSnapshot {
  return {
    leaves: flattenElements(beat.elements, time),
    camera: beat.camera ? sampleTransform(beat.camera, time) : null,
  };
}

function transformChanged(before: Transform, after: Transform): boolean {
  return Math.abs(before.x - after.x) > 0.01
    || Math.abs(before.y - after.y) > 0.01
    || Math.abs(before.scale - after.scale) > 0.001
    || Math.abs(before.opacity - after.opacity) > 0.001
    || Math.abs(before.rotation - after.rotation) > 0.01;
}

function visibleMotionChanged(before: MotionSnapshot, after: MotionSnapshot): boolean {
  if (before.camera && after.camera) {
    // The player and exporter consume only camera x/y/scale; rotation and opacity are not rendered.
    if (Math.abs(before.camera.x - after.camera.x) > 0.01
      || Math.abs(before.camera.y - after.camera.y) > 0.01
      || Math.abs(before.camera.scale - after.camera.scale) > 0.001) return true;
  }
  if (before.leaves.length !== after.leaves.length) return true;
  return before.leaves.some((leaf, index) => {
    const other = after.leaves[index];
    if (!other || leaf.element.id !== other.element.id) return true;
    const wasVisible = leaf.transform.opacity >= 0.08;
    const isVisible = other.transform.opacity >= 0.08;
    if (wasVisible !== isVisible) return true;
    return wasVisible && isVisible && transformChanged(leaf.transform, other.transform);
  });
}

function reviewMotion(scene: Scene): QualityCheck {
  const issues: string[] = [];

  for (const beat of scene.beats) {
    const opening = flattenElements(beat.elements, 0.8);
    if (!opening.some((leaf) => leaf.transform.opacity > 0.1)) issues.push(`${beat.id} has a blank opening`);

    const times = reviewTimes(beat);
    let previous = motionSnapshot(beat, times[0]);
    let holdStart = times[0];
    let longestHold = 0;
    let longestHoldStart = 0;
    let moves = false;
    for (const time of times.slice(1)) {
      const current = motionSnapshot(beat, time);
      if (visibleMotionChanged(previous, current)) {
        moves = true;
        holdStart = time;
      } else {
        const hold = time - holdStart;
        if (hold > longestHold) {
          longestHold = hold;
          longestHoldStart = holdStart;
        }
      }
      previous = current;
    }
    if (!moves) issues.push(`${beat.id} is completely static`);
    if (longestHold > 1.8) issues.push(`${beat.id} has a ${longestHold.toFixed(1)}s visible dead hold from ${longestHoldStart.toFixed(2)}s`);

    const hasEasing = motionKeyframeLists(beat).some((frames) => frames.slice(1).some((frame) => frame.ease !== "linear"));
    if (!hasEasing) issues.push(`${beat.id} needs intentional easing`);
  }
  return result("motion", "Purposeful motion", issues, "No blank openings · eased transitions · no visible dead holds", scene);
}

function reviewLegibility(scene: Scene): QualityCheck {
  const issues: string[] = [];
  const sizes: number[] = [];
  const checkedText = new Set<string>();
  const contrastFailures = new Set<string>();

  for (const beat of scene.beats) {
    for (const time of reviewTimes(beat)) {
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
    scene,
  );
}

function reviewCaptions(scene: Scene): QualityCheck {
  const issues: string[] = [];
  if (!scene.captions) issues.push("Captions must be enabled");
  const style = captionStyleFor(scene);
  const colors = captionColors(scene);
  const fontSize = captionFontSize(scene);
  if (fontSize < 22) issues.push(`Captions are ${fontSize}px; use at least 22px for readable playback`);
  const textContrast = contrastRatio(colors.normal, colors.backdrop);
  if (textContrast < 4.5) issues.push(`Caption text contrast is ${textContrast.toFixed(1)}:1; use at least 4.5:1`);
  if (style.highlight) {
    const highlightContrast = contrastRatio(colors.highlight, colors.backdrop);
    if (highlightContrast < 4.5) issues.push(`Caption highlight contrast is ${highlightContrast.toFixed(1)}:1; choose a brighter accent or different background`);
  }
  for (const beat of scene.beats) {
    if (beat.narration.trim().length < 12) issues.push(`${beat.id} needs useful narration`);
    if (beat.narration.length > 160) issues.push(`${beat.id} narration is too long`);
  }
  return result(
    "captions",
    "Narration & captions",
    issues,
    `Caption copy ready for all ${scene.beats.length} beats`,
    scene,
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
  return result("performance", "Render budget", issues, `${scene.brandLogo ? "Local vectors + embedded logo" : "Vector only"} · ≤ ${budget}`, scene);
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
