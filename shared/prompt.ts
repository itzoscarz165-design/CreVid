/** Prompt parsing and motion direction shared by chat, live AI, and the deterministic demos. */

export const MAX_PROMPT_LENGTH = 4000;
export const PROMPT_DIRECTION_HEADER = "CreVid motion direction";
const DIRECTION_MARKER = `\n\n${PROMPT_DIRECTION_HEADER}:\n`;

export function isEnhancedPrompt(prompt: string): boolean {
  return prompt.includes(DIRECTION_MARKER);
}

/** The author's original words, without the appended direction block used for demo titles. */
export function promptSource(prompt: string): string {
  return prompt.split(DIRECTION_MARKER)[0].trim();
}

export function titleFromPrompt(prompt: string): string {
  const cleaned = promptSource(prompt)
    .replace(/\b\d+(?:\.\d+)?\s*(?:-|\s)?seconds?\b/gi, "")
    .replace(/^(please\s+)?(create|make|generate|animate|design|build)\s+(me\s+)?/i, "")
    .replace(/^(an?\s+)?(animation|video|scene|motion\s+graphic|motion\s+piece|short|paper-cut\s+short)\s*/i, "")
    .replace(/^(about|for)\s+/i, "")
    .replace(/[.!?]+$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const value = cleaned.length >= 3 ? cleaned : "Untitled motion study";
  const shortened = value.length <= 46 ? value : `${value.slice(0, 45).replace(/\s+\S*$/, "")}…`;
  return shortened.charAt(0).toUpperCase() + shortened.slice(1);
}

/** The first explicit duration in the prompt, or null when the prompt does not request one. */
export function requestedDurationSeconds(prompt: string): number | null {
  const match = prompt.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?seconds?/i);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/**
 * Vertical paper-cut shorts are requested with words that mean "phone-sized, tactile, cut-paper",
 * not with the product/explainer/story words the landscape demo already handles.
 */
export function isPaperRequest(prompt: string): boolean {
  return /\bpaper|papercut|paper[\s-]cut|stop[\s-]?motion|collage|cut[\s-]?out|tiktok|reels?\b|short[\s-]?form|shorts\b|vertical|9:16|portrait|upright/i.test(prompt);
}

/** Explicit short-form requests get a hook, chapter labels, and a follow CTA in vertical demos. */
export function isShortFormRequest(prompt: string): boolean {
  return /\btiktok\b|\breels?\b|\bshorts\b|\bshort[\s-]?form\b/i.test(prompt);
}

/** A wider stage is only used when the prompt actually asks for one. */
export function wantsLandscape(prompt: string): boolean {
  return /\blandscape\b|\bwide[s]?\b|16:9|\bcinematic\b/i.test(prompt);
}

/** Puppet shorts need jointed characters, so they are requested by name rather than by "paper". */
export function isPuppetRequest(prompt: string): boolean {
  return /\bpuppets?\b|\bmarionette|cut[\s-]?out character|paper character|jointed|animated character|\bpaper puppet\b/i.test(prompt);
}

/**
 * Add explicit, editable animation intent without replacing the author's idea. The same compiler
 * runs in the composer and on the server, so a short prompt still gives live AI a useful brief.
 */
export function enhanceMotionPrompt(prompt: string): string {
  const source = prompt.trim();
  if (!source || isEnhancedPrompt(source)) return source;

  const puppet = isPuppetRequest(source);
  const paper = !puppet && isPaperRequest(source);
  const landscape = puppet ? wantsLandscape(source) : !paper;
  const shortForm = isShortFormRequest(source);
  const requested = requestedDurationSeconds(source);
  const format = puppet
    ? `${landscape ? "16:9 landscape" : "9:16 vertical"} paper-puppet film with articulated joints`
    : paper
      ? "9:16 vertical paper-cut film with layered sheets"
      : "16:9 landscape motion spot";
  const beats = puppet ? "4–12 shots" : paper ? "4 beats" : "2–4 beats";
  const runtime = requested === null
    ? "choose a runtime inside the format rules"
    : `honor the requested ${requested} seconds when the format allows it`;
  const motion = /\b(playful|bouncy|springy)\b/i.test(source)
    ? "Use controlled spring overshoot for personality, then damp every move into a stable pose"
    : /\b(minimal|elegant|calm|luxury)\b/i.test(source)
      ? "Use restrained ease-out entrances and slow ease-in-out drift with generous visual breathing room"
      : "Use staggered ease-out entrances, ease-in-out travel, and subtle continuing movement";
  const camera = puppet
    ? "Motivate each pan or zoom with the action, preserve joint readability, and use layered parallax"
    : "Keep a locked, title-safe camera with clear hierarchy and no props crossing copy";
  const ending = shortForm
    ? "Resolve the action, then hold a readable follow or creation CTA"
    : "Resolve every moving part into a stable, high-contrast final frame";
  const direction = [
    `- Format: ${format}; ${beats}; ${runtime}.`,
    "- Creative explanation: Expand the author's exact idea into a clear visual story. Establish the subject and context, demonstrate the main action or benefit, and resolve with a concise takeaway; preserve the stated audience, message, style, and constraints without inventing facts or substituting a generic concept.",
    `- Motion: ${motion}. Give each beat a visible entrance, one clear main action, secondary follow-through, and no dead holds.`,
    `- Composition: ${camera}; keep type legible throughout every transition.`,
    `- Ending: ${ending}.`,
  ].join("\n");
  const enhanced = `${source}${DIRECTION_MARKER}${direction}`;
  // Very long author prompts already carry substantial direction; never truncate their words.
  return enhanced.length <= MAX_PROMPT_LENGTH ? enhanced : source;
}
